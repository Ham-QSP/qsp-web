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

import {beforeEach, describe, expect, test, vi} from 'vitest'
import {nextTick} from 'vue'
import {flushPromises} from '@vue/test-utils'
import {VSlider, VSwitch} from 'vuetify/components'
import {RigFunction, RigLevel, RigTransmitAction, RigTransmitState, RigVfoMode} from '@ham-qsp/proto-files'
import TransceiverControl from '@/components/TransceiverControl.vue'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore, VfoMode} from '@/stores/agentControl'
import {useTransmitStore} from '@/stores/transmit'
import {usePreferencesStore} from '@/stores/preferences'
import type {TransmitCapabilities, TransmitStatus} from '@/rig/transmitControls'
import {button, element, mountApp, useTestPinia} from '../support/app'
import {fakeDataChannel, transceiverBytes} from '../support/agent'
import {installPath2D, recordingContext} from '../support/canvas'
import {installFakeMicrophone, installFakeWorker} from '../support/microphone'
import {FakeSender} from '../support/webrtc'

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

async function setUp(connected = true, transmit: TransmitCapabilities | null = null) {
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
      transmit,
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
    bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: at.x, clientY: at.y, ...init,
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

describe('transmitting', () => {
  const AMBER = '#FFB547'
  const RED = '#FF6B6B'
  const full: TransmitCapabilities = {
    allowed: true, timeLimitSeconds: 180, tune: true,
    levels: {pwr: level, cmp: level}, functions: {cmp: switchable, tun: switchable},
  }
  let transmit: ReturnType<typeof useTransmitStore>
  let asked: string[]
  /** The transmit store has something to stop. */
  let underWay: boolean

  /** With a transmit store that only notes what the gestures ask. */
  async function setUpTransmitter(capability: TransmitCapabilities = full) {
    const wrapper = await setUp(true, capability)
    transmit = useTransmitStore()
    asked = []
    underWay = false
    for (const action of ['press', 'release', 'cancel', 'stopNow', 'tune'] as const) {
      vi.spyOn(transmit, action).mockImplementation(() => { asked.push(action) })
    }
    vi.spyOn(transmit, 'stop').mockImplementation(() => {
      if (underWay) asked.push('stop')
      return underWay
    })
    return wrapper
  }

  async function air(status: Partial<TransmitStatus>) {
    store.transmitStatus = {activity: 'receive', own: false, end: null, since: null, ...status}
    await nextTick()
  }
  const onTheAir = (own = true) => air({activity: 'transmit', own, since: Date.now()})
  /** The commands sent, without the STOP of the transmit store, which nothing asked in these tests. */
  const commands = () => agent.sent().slice(1).flatMap(({message}) => {
    const said = message.case === 'transceiver' ? message.value.transceiverMessage : undefined
    return said && said.case !== 'transmitCommandMessage' ? [said] : []
  })

  /** A display of this width, as high as its style says. */
  function layOut(width: number) {
    vi.mocked(HTMLCanvasElement.prototype.getBoundingClientRect).mockImplementation(function (this: HTMLCanvasElement) {
      return {left: 0, top: 0, width, height: parseFloat(this.style.height) || 220} as never
    })
  }

  /** How the badge with this text is drawn: its last shape before the text. */
  function look(text: string) {
    const start = drawing.calls.map((call) => call.name).lastIndexOf('clearRect')
    const calls = drawing.calls.slice(start)
    const index = calls.findIndex((call) => call.name === 'fillText' && call.args[0] === text)
    if (index < 0) throw new Error(`"${text}" is not drawn`)
    const shape = calls.slice(0, index).findLast((call) => call.name === 'fill' || call.name === 'stroke')
    const filled = shape?.name === 'fill'
    // The frequency comes first, without a shape
    return {filled, color: filled ? shape?.fillStyle : shape?.strokeStyle, alpha: (shape ?? calls[index]).globalAlpha}
  }

  test('a transmitter sees the amber settings and the red outline of TX', async () => {
    await setUpTransmitter()
    expect(texts()).toEqual(expect.arrayContaining(['TX', 'PWR', 'MIC', 'CMP', 'TUN']))
    expect(look('TX')).toEqual({filled: false, color: RED, alpha: 1})
    for (const setting of ['PWR', 'MIC', 'CMP', 'TUN']) expect(look(setting)).toMatchObject({filled: false, color: AMBER})
    store.transmitSettings.functions.tun = true
    await nextTick()
    expect(look('TUN')).toMatchObject({filled: true, color: AMBER})
  })

  /** The segments lit in a badge, drawn right after its text. */
  const litSegments = (name: string) => {
    const calls = drawing.calls.slice(drawing.calls.findLastIndex((call) => call.name === 'fillText' && call.args[0] === name) + 1)
    const segments = calls.slice(0, calls.findIndex((call) => call.name !== 'fillRect'))
    return segments.filter((call) => call.fillStyle === AMBER && call.globalAlpha === 1).length
  }

  test('PWR shows the power in segments, and follows it', async () => {
    await setUpTransmitter()
    expect(litSegments('PWR')).toBe(0)
    store.transmitSettings.levels.pwr = 0.3
    await nextTick()
    expect(litSegments('PWR')).toBe(3)
    store.transmitSettings.levels.pwr = 1
    await nextTick()
    expect(litSegments('PWR')).toBe(10)
  })

  test('MIC shows its gain in segments, half of them at 0 dB, and follows it', async () => {
    await setUpTransmitter()
    expect(litSegments('MIC')).toBe(5)
    for (const [gain, lit] of [[20, 10], [8, 7], [-12, 2], [-20, 0]]) {
      usePreferencesStore().setMicGain(gain)
      await nextTick()
      expect(litSegments('MIC')).toBe(lit)
    }
  })

  test('the red comes from the agent only: outlined after the press, filled once confirmed', async () => {
    await setUpTransmitter()
    fire('pointerdown', on('TX'))
    await nextTick()
    expect(asked).toEqual(['press'])
    expect(look('TX').filled).toBe(false)
    await onTheAir()
    expect(look('TX')).toEqual({filled: true, color: RED, alpha: 1})
    await onTheAir(false)
    expect(look('TX')).toEqual({filled: true, color: RED, alpha: 0.6})
    await air({activity: 'tune', own: true, since: Date.now()})
    expect(look('TUNE')).toEqual({filled: true, color: RED, alpha: 1})
    await air({})
    expect(look('TX').filled).toBe(false)
  })

  test('the text of a dimmed badge stays readable', async () => {
    await setUpTransmitter()
    await onTheAir(false)
    const start = drawing.calls.map((call) => call.name).lastIndexOf('clearRect')
    for (const text of ['TX', 'LSB', '40m']) {
      const drawn = drawing.calls.slice(start).find((call) => call.name === 'fillText' && call.args[0] === text)
      expect(drawn).toMatchObject({fillStyle: '#E6E9EF', globalAlpha: 1})
    }
  })

  test.each([320, 360, 599, 600, 1200])('at %i px the badges do not overlap, the band included, and stay in the display', async (width) => {
    layOut(width)
    await setUpTransmitter()
    const drawn = drawing.calls.slice(drawing.calls.map((call) => call.name).lastIndexOf('clearRect'))
    // Each badge is a rounded rectangle, but the one of the filter also has a curve
    const boxes = drawn.filter((call) => call.name === 'roundRect').map(({args}) => {
      const [left, top, boxWidth, height] = args as number[]
      return {left, top, right: left + boxWidth, bottom: top + height}
    })
    expect(boxes).toHaveLength(12) // mode, band, filter, 4 of the receiver, TX and its 4 settings
    // The digits are 40 px high in these tests
    const digits = place('7.100.000')
    boxes.push({left: digits.x, top: digits.y, right: digits.x + 1, bottom: digits.y + 40})
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(width)
      expect(box.bottom).toBeLessThanOrEqual(canvas.height)
    }
    boxes.forEach((a, index) => boxes.slice(index + 1).forEach((b) => {
      const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
      expect(apart, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true)
    }))
  })

  test.each([[360, 72], [1200, 110]])('at %i px the band has the size and the text of the mode', async (width, badgeWidth) => {
    layOut(width)
    await setUpTransmitter()
    const drawn = drawing.calls.slice(drawing.calls.map((call) => call.name).lastIndexOf('clearRect'))
    const [mode, band] = ['LSB', '40m'].map((text) => {
      const index = drawn.findIndex((call) => call.name === 'fillText' && call.args[0] === text)
      const box = drawn.slice(0, index).findLast((call) => call.name === 'roundRect')
      return {size: box?.args.slice(2, 4), font: drawn[index].font}
    })
    expect(mode.size).toEqual([badgeWidth, 26])
    expect(mode.font).toMatch(/^bold 16px /)
    expect(band).toEqual(mode)
  })

  test('a filled badge is as large as an outlined one, whose line goes half outside', async () => {
    await setUpTransmitter()
    const box = () => drawing.calls.slice(0, drawing.calls.findLastIndex((call) => call.name === 'fillText' && call.args[0] === 'TX'))
      .findLast((call) => call.name === 'roundRect')!.args.slice(0, 4) as number[]
    const [left, top, width, height] = box()
    await onTheAir()
    expect(box()).toEqual([left - 1, top - 1, width + 2, height + 2])
  })

  test('on a phone the mode and the filter go beside the band, under the frequency', async () => {
    layOut(360)
    await setUpTransmitter()
    const [digits, band, shownMode, filter] = ['7.100.000', '40m', 'LSB', '2.4 kHz'].map(place)
    expect(band.y).toBeGreaterThan(digits.y + 40)
    expect([shownMode.y, filter.y]).toEqual([band.y, band.y])
    expect(band.x).toBeLessThan(shownMode.x)
    expect(shownMode.x).toBeLessThan(filter.x)
    tap('LSB')
    await flushPromises()
    expect(menu()?.textContent).toContain('CW')
  })

  test('the drawing follows the height of the display, even when the browser does not tell the change', async () => {
    // Up and down again within a frame, a ResizeObserver sees nothing
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    layOut(360)
    await setUpTransmitter({...full, allowed: false})
    for (const own of [{activity: 'transmit', since: 0}, {}] as const) {
      const before = canvas.height
      await air(own)
      expect(canvas.height).not.toBe(before)
      expect(canvas.height).toBe(parseFloat(canvas.style.height))
    }
  })

  test('the last 30 seconds are counted, each second', async () => {
    await setUpTransmitter()
    vi.useFakeTimers()
    await onTheAir()
    await vi.advanceTimersByTimeAsync(149_000)
    expect(texts()).toContain('TX')
    await vi.advanceTimersByTimeAsync(1000)
    expect(texts()).toContain('TX 30')
    await vi.advanceTimersByTimeAsync(1000)
    expect(texts()).toContain('TX 29')
    await vi.advanceTimersByTimeAsync(28_000)
    expect(texts()).toContain('TX 1')
    await air({})
    expect(texts()).toContain('TX')
    expect(vi.getTimerCount()).toBe(0)
  })

  test('after an interruption, the badge is dimmed without a countdown until the agent speaks', async () => {
    await setUpTransmitter()
    await air({activity: 'transmit', own: true, since: Date.now() - 170_000})
    expect(texts()).toContain('TX 10')
    transmit.interrupted()
    await nextTick()
    expect(look('TX')).toEqual({filled: true, color: RED, alpha: 0.6})
    await onTheAir()
    expect(look('TX')).toEqual({filled: true, color: RED, alpha: 1})
  })

  describe('for a screen reader', () => {
    const live = () => document.body.querySelector('[role="status"].d-sr-only')
    const said = () => live()?.textContent?.trim()

    test.each([true, false])('the state is told when it changes, not at the first display (allowed: %s)', async (allowed) => {
      await setUpTransmitter({...full, allowed})
      expect(said()).toBe('')
      await onTheAir()
      expect(said()).toBe('On the air')
      await air({activity: 'tune', own: true})
      expect(said()).toBe('Tuning')
      await onTheAir(false)
      expect(said()).toBe('Somebody else is on the air')
      await air({activity: 'tune', own: false})
      expect(said()).toBe('Somebody else is on the air')
      await air({})
      expect(said()).toBe('Receiving')
    })

    test('the first state of another transceiver is not told', async () => {
      await setUpTransmitter()
      await onTheAir()
      const capabilities = store.transceiverCapabilities
      store.transceiverCapabilities = null
      await air({})
      store.transceiverCapabilities = capabilities
      await nextTick()
      expect(said()).toBe('')
    })

    test('there is nothing for a transceiver that cannot transmit', async () => {
      await setUp()
      await onTheAir(false)
      expect(live()).toBeNull()
    })
  })

  describe('the reach of TX', () => {
    const presses = ([x, y]: [number, number]) => {
      const {x: left, y: top} = on('TX')
      asked = []
      fire('pointerdown', {x: left + x, y: top + y})
      fire('pointerup', {x: left + x, y: top + y})
      return asked.length > 0
    }

    // TX is 76 by 56 px, its neighbours 8 px away
    test('on a phone it takes the gaps around it, and no more', async () => {
      layOut(360)
      await setUpTransmitter()
      expect(([[0, -35], [0, 35], [-45, 0], [45, 0]] as [number, number][]).map(presses)).toEqual([true, true, true, true])
      expect(([[0, -37], [0, 37], [-47, 0], [47, 0]] as [number, number][]).map(presses)).toEqual([false, false, false, false])
      const drawn = drawing.calls.filter((call) => call.name === 'roundRect').map(({args}) => args.slice(2, 4))
      expect(drawn).toContainEqual([74, 54])
      // The neighbours keep their own
      fire('pointermove', on('PWR'))
      tap('NR')
      expect(asked).toEqual([])
      expect(commands()).toHaveLength(1)
    })

    test('on a wide display it is the badge', async () => {
      await setUpTransmitter()
      // 110 by 48 px
      expect(([[0, -23], [0, 23], [-54, 0], [54, 0]] as [number, number][]).map(presses)).toEqual([true, true, true, true])
      expect(([[0, -25], [0, 25], [-56, 0], [56, 0]] as [number, number][]).map(presses)).toEqual([false, false, false, false])
    })
  })

  test('the release counts wherever the pointer is, and does nothing else', async () => {
    await setUpTransmitter()
    const capture = vi.spyOn(canvas, 'setPointerCapture')
    fire('pointerdown', on('TX'), {pointerType: 'touch', pointerId: 4})
    expect(capture).toHaveBeenCalledWith(4)
    fire('pointermove', on('LSB'), {pointerType: 'touch', pointerId: 4})
    fire('pointerup', on('LSB'), {pointerType: 'touch', pointerId: 4})
    fire('lostpointercapture', on('LSB'), {pointerType: 'touch', pointerId: 4})
    fire('click', on('LSB'))
    await flushPromises()
    expect(asked).toEqual(['press', 'release'])
    expect(menu()).toBeNull()
    expect(commands()).toEqual([])
    // The next click counts again
    fire('pointerdown', on('LSB'))
    await pickMenu('LSB')
    expect(menu()).not.toBeNull()
  })

  test('a press on TX that slides over the frequency does not move it', async () => {
    await setUpTransmitter()
    const from = on('TX')
    vi.useFakeTimers()
    fire('pointerdown', from)
    fire('pointermove', {x: from.x - 200, y: from.y - 100}, {button: -1, buttons: 1})
    vi.advanceTimersByTime(700)
    fire('pointerup', {x: from.x - 200, y: from.y - 100})
    expect(asked).toEqual(['press', 'release'])
    expect(commands()).toEqual([])
    expect(menu()).toBeNull()
  })

  test('a drag of the frequency that ends on TX does not transmit', async () => {
    await setUpTransmitter()
    drag()
    fire('pointermove', on('TX'))
    fire('pointerup', on('TX'))
    fire('click', on('TX'))
    expect(asked).toEqual([])
  })

  test.each([
    ['a cancelled pointer', () => fire('pointercancel', on('TX'))],
    ['a lost capture', () => fire('lostpointercapture', on('TX'))],
    ['a window that loses the focus', () => window.dispatchEvent(new Event('blur'))],
    ['a hidden page', () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    }],
  ])('%s during a hold interrupts it, and the next press counts', async (_, interrupt) => {
    await setUpTransmitter()
    interrupt()
    expect(asked).toEqual([])
    fire('pointerdown', on('TX'))
    interrupt()
    fire('pointerup', on('TX'))
    expect(asked).toEqual(['press', 'cancel'])
    fire('pointerdown', on('TX'))
    expect(asked).toEqual(['press', 'cancel', 'press'])
  })

  test('a page shown again does not interrupt', async () => {
    await setUpTransmitter()
    fire('pointerdown', on('TX'))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(asked).toEqual(['press'])
  })

  describe('the space bar', () => {
    const key = (type: 'keydown' | 'keyup', init: KeyboardEventInit = {}, target: EventTarget = document.body) => {
      const event = new KeyboardEvent(type, {code: 'Space', key: ' ', bubbles: true, cancelable: true, ...init})
      target.dispatchEvent(event)
      return event
    }

    test('does as the TX badge: a press, then a release, without repeating', async () => {
      await setUpTransmitter()
      expect(key('keydown').defaultPrevented).toBe(true)
      expect(key('keydown', {repeat: true}).defaultPrevented).toBe(true)
      expect(asked).toEqual(['press'])
      expect(key('keyup').defaultPrevented).toBe(true)
      expect(asked).toEqual(['press', 'release'])
      key('keyup')
      expect(asked).toEqual(['press', 'release'])
    })

    test('a key held since before starts nothing', async () => {
      await setUpTransmitter()
      key('keydown', {repeat: true})
      key('keyup')
      expect(asked).toEqual([])
    })

    test.each(['ctrlKey', 'altKey', 'metaKey', 'shiftKey'] as const)('with %s it is left to the browser', async (modifier) => {
      await setUpTransmitter()
      expect(key('keydown', {[modifier]: true}).defaultPrevented).toBe(false)
      expect(asked).toEqual([])
    })

    test('it is released even with a modifier pressed meanwhile', async () => {
      await setUpTransmitter()
      key('keydown')
      key('keyup', {shiftKey: true})
      expect(asked).toEqual(['press', 'release'])
    })

    test('Command pressed during a hold interrupts it: a Mac then no longer tells the release', async () => {
      await setUpTransmitter()
      key('keydown', {code: 'MetaLeft', key: 'Meta', metaKey: true})
      expect(asked).toEqual([])
      key('keydown')
      key('keydown', {code: 'MetaLeft', key: 'Meta', metaKey: true})
      expect(asked).toEqual(['press', 'cancel'])
    })

    test.each([
      ['a window that loses the focus', () => window.dispatchEvent(new Event('blur'))],
      ['a hidden page', () => {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
        document.dispatchEvent(new Event('visibilitychange'))
      }],
    ])('%s during a hold interrupts it', async (_, interrupt) => {
      await setUpTransmitter()
      key('keydown')
      interrupt()
      key('keydown', {repeat: true})
      key('keyup')
      expect(asked).toEqual(['press', 'cancel'])
    })

    test('it transmits wherever the focus is, without pressing the focused button', async () => {
      await setUpTransmitter()
      const focused = document.body.appendChild(document.createElement('button'))
      const seen = vi.fn()
      focused.addEventListener('keydown', seen)
      expect(key('keydown', {}, focused).defaultPrevented).toBe(true)
      expect(key('keyup', {}, focused).defaultPrevented).toBe(true)
      expect(seen).not.toHaveBeenCalled()
      expect(asked).toEqual(['press', 'release'])
      focused.remove()
    })

    test.each([['input', 'text', false], ['textarea', undefined, false], ['input', 'checkbox', true]])(
      'in a field (%s %s) it transmits: %s', async (tag, type, transmits) => {
        await setUpTransmitter()
        const field = document.body.appendChild(document.createElement(tag))
        if (type) field.setAttribute('type', type)
        expect(key('keydown', {}, field).defaultPrevented).toBe(transmits)
        expect(asked).toEqual(transmits ? ['press'] : [])
        field.remove()
      })

    test('a simple member keeps the space bar of the browser', async () => {
      await setUpTransmitter({...full, allowed: false})
      await onTheAir(false)
      expect(key('keydown').defaultPrevented).toBe(false)
      expect(asked).toEqual([])
    })

    test('it does nothing when the display is covered, but its release still counts', async () => {
      const wrapper = await setUpTransmitter()
      key('keydown')
      await wrapper.setProps({covered: true})
      key('keyup')
      expect(asked).toEqual(['press', 'release'])
      expect(key('keydown').defaultPrevented).toBe(false)
      expect(asked).toEqual(['press', 'release'])
    })

    test('during a drag on the frequency it starts nothing', async () => {
      await setUpTransmitter()
      fire('pointerdown', on('7.100.000'))
      key('keydown')
      key('keyup')
      expect(asked).toEqual([])
      fire('pointerup', on('7.100.000'))
    })

    test('the badge pressed during a hold takes over: the release of the key does nothing', async () => {
      await setUpTransmitter()
      key('keydown')
      fire('pointerdown', on('TX'))
      key('keyup')
      expect(asked).toEqual(['press', 'press'])
      fire('pointerup', on('TX'))
      expect(asked).toEqual(['press', 'press', 'release'])
    })

    test('pressed while the badge is held, it takes over', async () => {
      await setUpTransmitter()
      fire('pointerdown', on('TX'))
      key('keydown')
      fire('pointerup', on('TX'))
      expect(asked).toEqual(['press', 'press'])
      key('keyup')
      expect(asked).toEqual(['press', 'press', 'release'])
    })

    test('it does nothing once the display is left', async () => {
      const wrapper = await setUpTransmitter()
      key('keydown')
      wrapper.unmount()
      key('keyup')
      expect(key('keydown').defaultPrevented).toBe(false)
      expect(asked).toEqual(['press', 'stopNow'])
    })
  })

  test('leaving the display stops at once', async () => {
    const wrapper = await setUpTransmitter()
    fire('pointerdown', on('TX'))
    wrapper.unmount()
    window.dispatchEvent(new Event('blur'))
    expect(asked).toEqual(['press', 'stopNow'])
  })

  test('a second finger neither starts nor ends a transmission', async () => {
    await setUpTransmitter()
    const second = {pointerType: 'touch', pointerId: 2, isPrimary: false}
    fire('pointerdown', on('TX'), second)
    fire('pointerup', on('TX'), second)
    expect(asked).toEqual([])
    fire('pointerdown', on('TX'), {pointerType: 'touch'})
    for (const text of ['TX', 'NR', '7.100.000']) {
      fire('pointerdown', on(text), second)
      fire('pointerup', on(text), second)
    }
    fire('pointercancel', on('TX'), second)
    expect(asked).toEqual(['press'])
    expect(document.body.querySelector('.frequency-slider')).toBeNull()
    fire('pointerup', on('TX'), {pointerType: 'touch'})
    expect(asked).toEqual(['press', 'release'])
  })

  test('TX pressed with another pointer during a drag does nothing', async () => {
    await setUpTransmitter()
    drag()
    fire('pointerdown', on('TX'), {pointerType: 'touch', pointerId: 2})
    expect(asked).toEqual([])
  })

  test.each([{button: 2}, {button: 1}, {ctrlKey: true}])('a mouse press with %o does not transmit', async (init) => {
    await setUpTransmitter()
    fire('pointerdown', on('TX'), init)
    fire('pointerup', on('TX'), init)
    expect(asked).toEqual([])
  })

  test('a right button pressed during a hold changes nothing: the release of the left one ends it', async () => {
    await setUpTransmitter()
    fire('pointerdown', on('TX'), {buttons: 1})
    // A browser tells the other buttons with moves, and the release once none is pressed
    fire('pointermove', on('TX'), {button: 2, buttons: 3})
    expect(asked).toEqual(['press'])
    fire('pointermove', on('TX'), {button: 0, buttons: 2})
    expect(asked).toEqual(['press', 'release'])
    fire('pointerup', on('TX'), {button: 2, buttons: 0})
    expect(asked).toEqual(['press', 'release'])
  })

  describe.each([
    ['another finger on the page', {pointerType: 'touch', pointerId: 2, isPrimary: false}],
    ['Ctrl held', {ctrlKey: true}],
  ])('a press on TX with %s', (_, init) => {
    test('stops what is under way, and the rest of the gesture does nothing', async () => {
      await setUpTransmitter()
      underWay = true
      fire('pointerdown', on('TX'), init)
      underWay = false
      fire('pointermove', on('LSB'), init)
      fire('pointerup', on('LSB'), init)
      fire('click', on('LSB'))
      await flushPromises()
      expect(asked).toEqual(['stop'])
      expect(menu()).toBeNull()
    })

    test('starts nothing at rest', async () => {
      await setUpTransmitter()
      fire('pointerdown', on('TX'), init)
      fire('pointerup', on('TX'), init)
      expect(asked).toEqual([])
    })

    // With the real transmit store
    test.each([true, false])('stops a latched transmission (confirmed: %s), and does not start another', async (confirmed) => {
      await setUp(true, full)
      vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date']})
      installFakeMicrophone()
      installFakeWorker()
      useAgentConnectionStore().audioSender = new FakeSender() as never
      await usePreferencesStore().refreshDevices()
      const orders = () => agent.sent().flatMap(({message}) => {
        const said = message.case === 'transceiver' ? message.value.transceiverMessage : undefined
        return said?.case === 'transmitCommandMessage' ? [said.value.action] : []
      })
      const press = async (with_: PointerEventInit) => {
        fire('pointerdown', on('TX'), with_)
        await vi.advanceTimersByTimeAsync(0)
        fire('pointerup', on('TX'), with_)
        fire('click', on('TX'))
        await vi.advanceTimersByTimeAsync(1000)
      }
      await press(init)
      expect(orders()).toEqual([])
      await press({})
      expect(orders()).toEqual([RigTransmitAction.START])
      if (confirmed) await store.messageReceived(transceiverBytes({case: 'transmitStateMessage', value: {state: RigTransmitState.TRANSMIT, own: true}}))
      await press(init)
      expect(orders()).toEqual([RigTransmitAction.START, RigTransmitAction.STOP])
    })
  })

  test('a press of the pointer that holds TX already interrupts: its release was lost', async () => {
    await setUpTransmitter()
    fire('pointerdown', on('TX'))
    fire('pointerdown', on('TX'))
    fire('pointerup', on('TX'))
    expect(asked).toEqual(['press', 'cancel'])
    fire('pointerdown', on('TX'))
    expect(asked).toEqual(['press', 'cancel', 'press'])
  })

  test('a long press on TX opens no context menu', async () => {
    await setUpTransmitter()
    expect(fire('pointerdown', on('TX'), {pointerType: 'touch'}).defaultPrevented).toBe(true)
    expect(fire('contextmenu', on('TX')).defaultPrevented).toBe(true)
  })

  test('a simple member sees TX only while somebody is on the air, and cannot use it', async () => {
    await setUpTransmitter({...full, allowed: false})
    for (const text of ['TX', 'PWR', 'MIC', 'CMP', 'TUN']) expect(texts()).not.toContain(text)
    await onTheAir(false)
    expect(look('TX')).toEqual({filled: true, color: RED, alpha: 0.6})
    expect(texts()).not.toContain('PWR')
    vi.mocked(transmit.press).mockRestore()
    tap('TX')
    fire('pointermove', on('TX'))
    await nextTick()
    expect(canvas.style.cursor).toBe('default')
    expect(menu()).toBeNull()
    expect(agent.sent()).toHaveLength(1) // the hello only
    await air({})
    expect(texts()).not.toContain('TX')
  })

  test('without the capability nothing is shown, even on the air', async () => {
    await setUp()
    await onTheAir(false)
    expect(texts()).not.toContain('TX')
  })

  test('the pointer tells that TX and the settings can be pressed', async () => {
    await setUpTransmitter()
    for (const text of ['TX', 'PWR']) {
      fire('pointermove', on(text))
      await nextTick()
      expect(canvas.style.cursor).toBe('pointer')
    }
  })

  describe('while somebody is on the air', () => {
    test('the frequency, the mode, the band and the filter are dimmed and do nothing', async () => {
      await setUpTransmitter()
      const parts = ['7.100.000', 'LSB', '40m', '2.4 kHz']
      expect(parts.map((text) => look(text).alpha)).toEqual([1, 1, 1, 1])
      await onTheAir(false)
      expect(parts.map((text) => look(text).alpha)).toEqual([0.6, 0.6, 0.6, 0.6])
      for (const text of ['LSB', '40m', '2.4 kHz']) {
        fire('pointermove', on(text))
        await nextTick()
        expect(canvas.style.cursor).toBe('not-allowed')
        tap(text)
        await flushPromises()
        expect(menu()).toBeNull()
      }
      fire('pointerdown', on('7.100.000'))
      await nextTick()
      expect(document.body.querySelector('.frequency-slider')).toBeNull()
      fire('pointermove', on('7.100.000'))
      await nextTick()
      expect(canvas.style.cursor).toBe('not-allowed')
      await air({})
      expect(look('LSB').alpha).toBe(1)
    })

    test('the receiver and the settings still work', async () => {
      await setUpTransmitter()
      await onTheAir()
      tap('NR')
      tap('CMP')
      expect(commands()).toHaveLength(2)
    })

    test('a drag under way ends without another frequency, on the one of the agent', async () => {
      await setUpTransmitter()
      const {from} = await heldBack()
      const before = commands().length
      await onTheAir(false)
      expect(document.body.querySelector('.frequency-slider')).toBeNull()
      expect(store.vfoState!.frequency).toBe(7_100_000)
      expect(shown()).toBe(7_100_000)
      fire('pointerup', from)
      expect(commands()).toHaveLength(before)
    })

    test.each(['LSB', '40m', '2.4 kHz'])('the menu of %s closes', async (text) => {
      await setUpTransmitter()
      await pickMenu(text)
      expect(menu()).not.toBeNull()
      await onTheAir(false)
      await flushPromises()
      expect(menu()).toBeNull()
    })
  })

  describe('the settings', () => {
    const slider = (wrapper: Awaited<ReturnType<typeof setUp>>) => wrapper.findComponent(VSlider)

    test.each([['PWR', 'Transmit power'], ['MIC', 'Microphone gain']])('a tap on %s opens its slider', async (text, title) => {
      const wrapper = await setUpTransmitter()
      tap(text)
      await flushPromises()
      expect(menu()?.textContent).toContain(title)
      expect(slider(wrapper).exists()).toBe(true)
      expect(wrapper.findComponent(VSwitch).exists()).toBe(false)
      expect(commands()).toEqual([])
    })

    test.each([['CMP', RigFunction.COMPRESSOR], ['TUN', RigFunction.TUNER]])('a tap on %s switches it on, then off', async (text, rigFunction) => {
      await setUpTransmitter()
      tap(text)
      expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: rigFunction, enabled: true}})
      await nextTick()
      tap(text)
      expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: rigFunction, enabled: false}})
      expect(menu()).toBeNull()
    })

    test('a compressor without a switch comes back to its last level', async () => {
      await setUpTransmitter({...full, functions: {}})
      store.transmitSettings.levels.cmp = 0.3
      await nextTick()
      tap('CMP')
      expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level: RigLevel.COMPRESSOR, value: 0}})
      await nextTick()
      tap('CMP')
      expect(agent.last().value.value).toBeCloseTo(0.3)
    })

    test('a tap on a tuner that can only tune opens its menu, and does not transmit', async () => {
      await setUpTransmitter({...full, functions: {}})
      tap('TUN')
      await flushPromises()
      expect(menu()?.textContent).toContain('Tune now')
      expect(asked).toEqual([])
      expect(commands()).toEqual([])
    })

    test('a long press opens the menu without switching', async () => {
      const wrapper = await setUpTransmitter()
      vi.useFakeTimers()
      const at = on('CMP')
      fire('pointerdown', at, {pointerType: 'touch'})
      vi.advanceTimersByTime(600)
      await nextTick()
      expect(menu()?.textContent).toContain('Speech compressor')
      expect(wrapper.findComponent(VSwitch).exists()).toBe(true)
      expect(slider(wrapper).exists()).toBe(true)
      fire('pointerup', at, {pointerType: 'touch'})
      fire('click', at)
      expect(commands()).toEqual([])
    })

    test('the switch and the level of the compressor go to the rig', async () => {
      const wrapper = await setUpTransmitter()
      await openMenu('CMP')
      wrapper.findComponent(VSwitch).vm.$emit('update:modelValue', true)
      expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: RigFunction.COMPRESSOR, enabled: true}})
      slider(wrapper).vm.$emit('end', 0.4)
      expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level: RigLevel.COMPRESSOR}})
      expect(agent.last().value.value).toBeCloseTo(0.4)
    })

    test('the power goes to the rig at most each 100 ms, and at the release', async () => {
      const wrapper = await setUpTransmitter()
      await openMenu('PWR')
      slider(wrapper).vm.$emit('update:modelValue', 0.2)
      slider(wrapper).vm.$emit('update:modelValue', 0.3)
      await nextTick()
      expect(menu()?.textContent).toContain('30 %')
      expect(commands()).toHaveLength(1)
      slider(wrapper).vm.$emit('end', 0.5)
      expect(commands()).toHaveLength(2)
      expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level: RigLevel.RF_POWER, value: 0.5}})
    })

    test('a menu closed during the slide sends the last power', async () => {
      const wrapper = await setUpTransmitter()
      await openMenu('PWR')
      slider(wrapper).vm.$emit('update:modelValue', 0.2)
      slider(wrapper).vm.$emit('update:modelValue', 0.6)
      wrapper.findComponent({name: 'VMenu'}).vm.$emit('update:modelValue', false)
      expect(agent.last()).toMatchObject({value: {level: RigLevel.RF_POWER}})
      expect(agent.last().value.value).toBeCloseTo(0.6)
    })

    test('the microphone gain goes from -20 to 20 dB, and stays in the browser', async () => {
      const wrapper = await setUpTransmitter()
      await openMenu('MIC')
      expect(slider(wrapper).props()).toMatchObject({min: -20, max: 20, step: 1, modelValue: 0})
      slider(wrapper).vm.$emit('update:modelValue', 6)
      await nextTick()
      expect(usePreferencesStore().micGainDb).toBe(6)
      expect(menu()?.textContent).toContain('+6 dB')
      slider(wrapper).vm.$emit('end', 7)
      expect(usePreferencesStore().micGainDb).toBe(7)
      expect(commands()).toEqual([])
    })

    test('"Tune now" tunes without closing the menu, and is disabled on the air', async () => {
      await setUpTransmitter()
      await openMenu('TUN')
      await button('Tune now').trigger('click')
      expect(asked).toEqual(['tune'])
      expect(menu()).not.toBeNull()
      await onTheAir(false)
      expect(button('Tune now').element.disabled).toBe(true)
      expect(menu()).not.toBeNull()
    })

    describe('a long press on TUN', () => {
      const hold = async (init: PointerEventInit = {}) => {
        vi.useFakeTimers()
        const at = on('TUN')
        fire('pointerdown', at, {pointerType: 'touch', ...init})
        await vi.advanceTimersByTimeAsync(600)
        return at
      }

      test('starts a tuning, without a menu nor a switch', async () => {
        await setUpTransmitter()
        const at = await hold()
        expect(asked).toEqual(['tune'])
        fire('pointerup', at, {pointerType: 'touch'})
        fire('click', at)
        await nextTick()
        expect(menu()).toBeNull()
        expect(asked).toEqual(['tune'])
        expect(commands()).toEqual([])
      })

      test.each([true, false])('does nothing on the air (own: %s)', async (own) => {
        await setUpTransmitter()
        await onTheAir(own)
        await hold()
        expect(asked).toEqual([])
        expect(menu()).toBeNull()
      })

      test('opens the menu of a rig that cannot start a tuning', async () => {
        await setUpTransmitter({...full, tune: false})
        await hold()
        expect(asked).toEqual([])
        expect(menu()?.textContent).toContain('Antenna tuner')
      })

      test('a right click opens the menu, and does not transmit', async () => {
        await setUpTransmitter()
        await hold({pointerType: 'mouse', button: 2})
        expect(asked).toEqual([])
        expect(menu()?.textContent).toContain('Tune now')
      })

      test('does not tune once released, even when another finger came meanwhile', async () => {
        await setUpTransmitter()
        vi.useFakeTimers()
        const at = on('TUN')
        fire('pointerdown', at, {pointerType: 'touch', pointerId: 1})
        fire('pointerdown', on('CMP'), {pointerType: 'touch', pointerId: 2})
        fire('pointerup', at, {pointerType: 'touch', pointerId: 1})
        fire('pointerup', on('CMP'), {pointerType: 'touch', pointerId: 2})
        await vi.advanceTimersByTimeAsync(600)
        expect(asked).toEqual([])
      })

      test('does not tune when the mouse left the display at once: its release is not told', async () => {
        await setUpTransmitter()
        vi.useFakeTimers()
        const at = on('TUN')
        fire('pointerdown', at)
        fire('pointerleave', {x: at.x, y: at.y + 300})
        await vi.advanceTimersByTimeAsync(600)
        expect(asked).toEqual([])
      })
    })

    test('TUN is red while the rig tunes, even still held, and dimmed when another client tunes', async () => {
      await setUpTransmitter()
      vi.useFakeTimers()
      fire('pointerdown', on('TUN'), {pointerType: 'touch'})
      await vi.advanceTimersByTimeAsync(600)
      expect(look('TUN')).toMatchObject({filled: false, color: AMBER})
      await air({activity: 'tune', own: true, since: Date.now()})
      expect(look('TUN')).toEqual({filled: true, color: RED, alpha: 1})
      await air({activity: 'tune', own: false, since: Date.now()})
      expect(look('TUN')).toEqual({filled: true, color: RED, alpha: 0.6})
      await onTheAir()
      expect(look('TUN').color).toBe(AMBER)
      fire('pointerup', on('TUN'), {pointerType: 'touch'})
      await air({})
      expect(look('TUN')).toEqual({filled: false, color: AMBER, alpha: 1})
    })

    test('a rig that cannot start a tuning has no "Tune now"', async () => {
      await setUpTransmitter({...full, tune: false})
      await openMenu('TUN')
      expect(menu()?.textContent).toContain('Antenna tuner')
      expect(menu()?.textContent).not.toContain('Tune now')
    })
  })
})
