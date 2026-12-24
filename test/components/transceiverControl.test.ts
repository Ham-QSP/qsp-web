/*
    Copyright (C) 2026 Florian MAZEN

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as
    published by the Free Software Foundation, either version 3 of the
    License, or (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import {beforeEach, expect, test, vi} from 'vitest'
import {nextTick} from 'vue'
import {flushPromises} from '@vue/test-utils'
import {VSlider, VSwitch} from 'vuetify/components'
import {RigFunction, RigLevel, RigVfoMode} from '@ham-qsp/proto-files'
import TransceiverControl from '@/components/TransceiverControl.vue'
import {useAgentControlStore, VfoMode} from '@/stores/agentControl'
import {button, element, mountApp, useTestPinia} from '../support/app'
import {fakeDataChannel, transceiverBytes} from '../support/agent'
import {installPath2D, recordingContext} from '../support/canvas'

let store: ReturnType<typeof useAgentControlStore>
let agent: ReturnType<typeof fakeDataChannel>
let drawing: ReturnType<typeof recordingContext>
let canvas: HTMLCanvasElement

const level = {readable: true, settable: true, min: 0, max: 1, step: 0.1}
const switchable = {readable: true, settable: true}

beforeEach(async () => {
  vi.useRealTimers()
  for (const name of ['log', 'debug', 'warn'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  installPath2D()
  drawing = recordingContext()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawing.context as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({left: 0, top: 0, width: 800, height: 300} as never)
})

/** The texts of the last drawing, with their places. */
function lastDrawing() {
  const start = drawing.calls.map((call) => call.name).lastIndexOf('clearRect')
  return drawing.calls.slice(start).filter((call) => call.name === 'fillText')
    .map((call) => ({text: String(call.args[0]), x: Number(call.args[1]), y: Number(call.args[2])}))
}

const texts = () => lastDrawing().map((drawn) => drawn.text)

function place(text: string) {
  const found = lastDrawing().find((drawn) => drawn.text === text)
  if (!found) throw new Error(`"${text}" is not drawn, only ${texts().join(', ')}`)
  return found
}

/** The frequency is drawn from its top left corner, the badges around their center. */
function on(text: string) {
  const {x, y} = place(text)
  return text.includes('.') && text.length > 4 ? {x: x + 20, y: y + 10} : {x, y}
}

async function setUp(connected = true) {
  const pinia = useTestPinia()
  store = useAgentControlStore()
  agent = fakeDataChannel()
  if (connected) {
    store.registerDataChannel(agent.channel)
    store.vfoState = {frequency: 7_100_000, mode: VfoMode.LSB, filterWidth: 2400}
    store.receiverState = {levels: {att: 0, rf: 1, sql: 0, nr: 0.5}, functions: {nr: false}}
    store.transceiverCapabilities = {
      rigModel: 1, modelName: 'IC-7300', manufacturerName: 'Icom',
      rxFrequencyRanges: [{
        listId: 0, lowerFrequencyHz: 1_800_000n, upperFrequencyHz: 30_000_000n,
        modes: [VfoMode.LSB, VfoMode.CW], vfo: [], antenna: [],
      }],
      txFrequencyRanges: [],
      filters: [{mode: VfoMode.LSB, normalWidthHz: 2400, widthsHz: [1800, 2400]}],
      receiver: {
        levels: {nr: level, att: level, rf: level, sql: level},
        functions: {nr: switchable},
        preampDb: [],
        attenuatorDb: [12, 20],
      },
    }
  }
  const {wrapper} = await mountApp(TransceiverControl, {pinia})
  canvas = wrapper.find('canvas').element
  await vi.waitFor(() => {
    if (!drawing.calls.some((call) => call.name === (connected ? 'fillText' : 'fillRect'))) throw new Error('not drawn yet')
  })
  return wrapper
}

function fire(type: string, at: {x: number, y: number}, init: PointerEventInit = {}) {
  const event = new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: at.x, clientY: at.y, ...init,
  })
  Object.defineProperties(event, {offsetX: {value: at.x}, offsetY: {value: at.y}})
  canvas.dispatchEvent(event)
  return event
}

function tap(text: string) {
  const at = on(text)
  fire('pointerdown', at)
  fire('pointerup', at)
  fire('click', at)
}

async function openMenu(text: string) {
  const at = on(text)
  fire('pointerdown', at, {button: 2})
  fire('pointerup', at, {button: 2})
  await flushPromises()
}

async function pickMenu(text: string) {
  fire('click', on(text))
  await flushPromises()
}

const menu = () => document.body.querySelector('.v-overlay--active')
const sent = () => agent.sent().length - 1 // the hello

test('the display shows the frequency, the mode, the band and the badges of the transceiver', async () => {
  await setUp()
  expect(texts()).toEqual(expect.arrayContaining(['7.100.000', 'LSB', '40m', '2.4 kHz', 'NR', 'ATT', 'RF', 'SQL']))
  expect(texts()).not.toContain('PRE')
  store.vfoState!.frequency = 14_200_000
  await nextTick()
  expect(texts()).toEqual(expect.arrayContaining(['14.200.000', '20m']))
})

test('nothing of the rig is drawn without a connection', async () => {
  await setUp(false)
  expect(texts()).toEqual([])
})

test('before the frequency is known, no band is shown', async () => {
  await setUp()
  store.vfoState!.frequency = 0
  await nextTick()
  expect(texts()).not.toContain('40m')
})

test('a tap on NR switches it on, then off', async () => {
  await setUp()
  tap('NR')
  expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: RigFunction.NOISE_REDUCTION, enabled: true}})
  await nextTick()
  tap('NR')
  expect(agent.last()).toMatchObject({case: 'functionMessage', value: {enabled: false}})
})

test('a tap on the squelch switches its level on', async () => {
  await setUp()
  tap('SQL')
  expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level: RigLevel.SQUELCH}})
  expect(agent.last().value.value).toBeGreaterThan(0)
})

test('a long press opens the menu without switching', async () => {
  await setUp()
  vi.useFakeTimers()
  const at = on('NR')
  fire('pointerdown', at, {pointerType: 'touch'})
  vi.advanceTimersByTime(599)
  expect(menu()).toBeNull()
  vi.advanceTimersByTime(1)
  await nextTick()
  expect(menu()?.textContent).toContain('Noise reduction')
  const context = new Event('contextmenu', {cancelable: true, bubbles: true})
  document.body.dispatchEvent(context)
  expect(context.defaultPrevented).toBe(true)
  fire('pointerup', at, {pointerType: 'touch'})
  fire('click', at)
  expect(sent()).toBe(0)
})

test('a right click opens the menu at once', async () => {
  await setUp()
  await openMenu('RF')
  expect(menu()?.textContent).toContain('RF gain')
  expect(sent()).toBe(0)
})

test.each([
  ['slides away', () => fire('pointermove', {x: on('NR').x + 11, y: on('NR').y})],
  ['is cancelled', () => fire('pointercancel', on('NR'))],
])('a press that %s does nothing', async (_, then) => {
  await setUp()
  vi.useFakeTimers()
  const at = on('NR')
  fire('pointerdown', at)
  then()
  vi.advanceTimersByTime(600)
  await nextTick()
  expect(menu()).toBeNull()
  fire('click', at)
  expect(sent()).toBe(0)
})

test('choosing a mode sends it and closes the menu', async () => {
  await setUp()
  await pickMenu('LSB')
  await button('CW').trigger('click')
  expect(agent.last()).toMatchObject({case: 'modeMessage', value: {mode: RigVfoMode.CW}})
  await flushPromises()
  expect(menu()).toBeNull()
})

test('choosing a band sends it', async () => {
  await setUp()
  await pickMenu('40m')
  await button('20m').trigger('click')
  expect(agent.last()).toMatchObject({case: 'bandMessage', value: {band: 8}})
})

test('choosing a filter width sends it', async () => {
  await setUp()
  await pickMenu('2.4 kHz')
  expect(menu()?.textContent).toContain('Normal')
  await element('.v-list-item-title', '1.8 kHz').trigger('click')
  expect(agent.last()).toMatchObject({case: 'filterMessage', value: {widthHz: 1800}})
})

test('choosing an attenuation sends it', async () => {
  await setUp()
  await openMenu('ATT')
  await element('.v-list-item-title', '20 dB').trigger('click')
  expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level: RigLevel.ATTENUATOR, value: 20}})
})

test('the switch of the menu switches the function', async () => {
  const wrapper = await setUp()
  await openMenu('NR')
  wrapper.findComponent(VSwitch).vm.$emit('update:modelValue', true)
  expect(agent.last()).toMatchObject({case: 'functionMessage', value: {enabled: true}})
})

test('the slider sends at most one level per 100 ms, and the last one at its release', async () => {
  const wrapper = await setUp()
  await openMenu('SQL')
  vi.useFakeTimers()
  const slider = wrapper.findComponent(VSlider)
  slider.vm.$emit('update:modelValue', 0.21)
  slider.vm.$emit('update:modelValue', 0.3)
  expect(sent()).toBe(1)
  expect(agent.last().value.value).toBeCloseTo(0.2)
  vi.advanceTimersByTime(100)
  slider.vm.$emit('update:modelValue', 0.4)
  expect(sent()).toBe(2)
  slider.vm.$emit('end', 0.7)
  expect(sent()).toBe(3)
  expect(agent.last().value.value).toBeCloseTo(0.7)
})

test('a menu closed during the slide sends the last level', async () => {
  const wrapper = await setUp()
  await openMenu('SQL')
  const slider = wrapper.findComponent(VSlider)
  slider.vm.$emit('update:modelValue', 0.2)
  slider.vm.$emit('update:modelValue', 0.6)
  wrapper.findComponent({name: 'VMenu'}).vm.$emit('update:modelValue', false)
  expect(agent.last().value.value).toBeCloseTo(0.6)
})

/** Drags the frequency upwards, one frame each 100 ms. */
function drag() {
  const from = on('7.100.000')
  vi.useFakeTimers()
  fire('pointerdown', from)
  fire('pointermove', {x: from.x, y: from.y - 100})
  vi.advanceTimersByTime(500)
  return from
}

const frequencies = () => agent.sent().slice(1).map((message) => {
  const value = (message.message.value as {transceiverMessage: {value: {frequency: bigint}}}).transceiverMessage.value
  return Number(value.frequency)
})

test('a vertical drag moves the frequency, and the last one is sent at the release', async () => {
  await setUp()
  const from = drag()
  await nextTick()
  expect(document.body.querySelector('.frequency-slider')).not.toBeNull()
  expect(canvas.style.cursor).toBe('ns-resize')
  fire('pointerup', {x: from.x, y: from.y - 100})
  await nextTick()
  const last = frequencies().at(-1)!
  expect(last).toBeGreaterThan(7_100_000)
  // The display does not jump back while the agent has not told its frequency
  expect(store.vfoState?.frequency).toBe(last)
  expect(texts()).toContain(last.toLocaleString('de-DE'))
  expect(document.body.querySelector('.frequency-slider')).toBeNull()
})

test('the frequency of the agent does not move the display during a drag', async () => {
  await setUp()
  drag()
  await nextTick()
  const dragged = store.vfoState!.frequency
  await store.messageReceived(transceiverBytes({case: 'frequencyMessage', value: {frequency: 7_000_000n}}))
  await nextTick()
  expect(store.vfoState!.frequency).not.toBe(dragged)
  expect(texts()).not.toContain('7.000.000')
})

test.each(['lostpointercapture', 'pointercancel'])('a %s ends the drag', async (type) => {
  await setUp()
  const from = drag()
  fire(type, from)
  await nextTick()
  expect(document.body.querySelector('.frequency-slider')).toBeNull()
})

test('another button or another pointer does not drag', async () => {
  await setUp()
  const from = on('7.100.000')
  fire('pointerdown', from, {button: 1})
  await nextTick()
  expect(document.body.querySelector('.frequency-slider')).toBeNull()
  fire('pointerdown', from)
  fire('pointermove', {x: from.x + 60, y: from.y}, {pointerId: 2})
  fire('pointerup', from, {pointerId: 2})
  await nextTick()
  expect(document.body.querySelector('.frequency-slider')).not.toBeNull()
  fire('pointerup', from)
})

test('the pointer tells what can be done', async () => {
  await setUp()
  const cursor = async (at: {x: number, y: number}) => {
    fire('pointermove', at)
    await nextTick()
    return canvas.style.cursor
  }
  expect(await cursor(on('7.100.000'))).toBe('move')
  expect(await cursor(on('NR'))).toBe('pointer')
  expect(await cursor(on('LSB'))).toBe('pointer')
  expect(await cursor({x: 1, y: 1})).toBe('default')
  await cursor(on('NR'))
  fire('pointerleave', {x: 0, y: 0})
  await nextTick()
  expect(canvas.style.cursor).toBe('default')
})

const shown = () => Number(texts().find((text) => /^\d+\.\d{3}\.\d{3}$/.test(text))!.replaceAll('.', ''))

/**
 * Drags the frequency to the left, a move each frame, up to a frame whose frequency is held back by the throttle: only
 * the end of the drag sends it. The lever alone steps too slowly to be held back.
 */
async function heldBack() {
  const from = on('7.100.000')
  vi.useFakeTimers()
  fire('pointerdown', from)
  for (let frame = 0; frame < 20; frame++) {
    fire('pointermove', {x: from.x - 20 - frame * 2, y: from.y})
    vi.advanceTimersByTime(16)
    await nextTick()
    if (shown() !== frequencies().at(-1)) return {from, last: shown()}
  }
  throw new Error('every frame was sent')
}

test('the release sends the frequency the throttle held back', async () => {
  await setUp()
  const {from, last} = await heldBack()
  const before = frequencies().length
  fire('pointerup', from)
  expect(frequencies().slice(before)).toEqual([last])
  expect(store.vfoState!.frequency).toBe(last)
})

test('leaving during a drag sends the last frequency and frees the context menu', async () => {
  const wrapper = await setUp()
  const {last} = await heldBack()
  const before = frequencies().length
  wrapper.unmount()
  expect(frequencies().slice(before)).toEqual([last])
  expect(store.vfoState!.frequency).toBe(last)
  const context = new Event('contextmenu', {cancelable: true, bubbles: true})
  document.body.dispatchEvent(context)
  expect(context.defaultPrevented).toBe(false)
})
