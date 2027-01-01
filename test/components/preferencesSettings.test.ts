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
import {flushPromises, type VueWrapper} from '@vue/test-utils'
import {VSelect} from 'vuetify/components'
import PreferencesSettings from '@/components/settings/preferences/PreferencesSettings.vue'
import {usePreferencesStore} from '@/stores/preferences'
import {button, mountApp, useTestPinia} from '../support/app'

type Device = {kind: string, deviceId: string, label: string}

const usbMic: Device = {kind: 'audioinput', deviceId: 'usb', label: 'USB mic'}
const laptopMic: Device = {kind: 'audioinput', deviceId: 'laptop', label: 'Laptop mic'}
const headset: Device = {kind: 'audiooutput', deviceId: 'headset', label: 'USB headset'}

let devices: Device[]
let mediaDevices: EventTarget & {enumerateDevices: ReturnType<typeof vi.fn>, getUserMedia: ReturnType<typeof vi.fn>}
let track: {stop: ReturnType<typeof vi.fn>}
let context: {
  createMediaStreamSource: ReturnType<typeof vi.fn>, createAnalyser: ReturnType<typeof vi.fn>,
  state: string, resume: ReturnType<typeof vi.fn>, close: ReturnType<typeof vi.fn>, destination: object, source: {connect: ReturnType<typeof vi.fn>},
}
let samples: number

/** The analyser answers with a constant signal of this amplitude. */
const signal = (amplitude: number) => { samples = amplitude }

beforeEach(() => {
  vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  localStorage.clear()
  devices = [usbMic, laptopMic, headset]
  track = {stop: vi.fn()}
  mediaDevices = Object.assign(new EventTarget(), {
    enumerateDevices: vi.fn(async () => devices),
    getUserMedia: vi.fn(async () => ({getTracks: () => [track]})),
  })
  vi.stubGlobal('navigator', {userAgent: '', mediaDevices})
  signal(0)
  const analyser = {
    fftSize: 0,
    getFloatTimeDomainData: (buffer: Float32Array) => buffer.fill(samples),
  }
  const source = {connect: vi.fn()}
  context = {
    createMediaStreamSource: vi.fn(() => source),
    createAnalyser: vi.fn(() => analyser),
    state: 'running',
    resume: vi.fn(async () => { context.state = 'running' }),
    close: vi.fn(async () => {}),
    destination: {},
    source,
  }
  vi.stubGlobal('AudioContext', vi.fn(function () { return context }))
})

async function mountPage() {
  const pinia = useTestPinia()
  usePreferencesStore().sinkSupported = true
  return (await mountApp(PreferencesSettings, {pinia})).wrapper
}

const selects = (wrapper: VueWrapper) => wrapper.findAllComponents(VSelect)
const select = (wrapper: VueWrapper, label: string) =>
  selects(wrapper).find((s) => s.props('label') === label)!
const titles = (wrapper: VueWrapper, label: string) =>
  (select(wrapper, label).props('items') as {title: string}[]).map((item) => item.title)

test('the microphones are listed by name after the system default', async () => {
  const wrapper = await mountPage()
  expect(titles(wrapper, 'Microphone')).toEqual(['System default', 'USB mic', 'Laptop mic'])
  expect(titles(wrapper, 'Audio output')).toEqual(['System default', 'USB headset'])
})

test('choosing a microphone is remembered', async () => {
  const wrapper = await mountPage()
  select(wrapper, 'Microphone').vm.$emit('update:modelValue', 'usb')
  await flushPromises()
  expect(select(wrapper, 'Microphone').props('modelValue')).toBe('usb')
  expect(JSON.parse(localStorage.getItem('qsp:preferences')!).inputHistory).toEqual(['usb'])
})

test('the button to allow access shows while the names are hidden', async () => {
  devices = [{...usbMic, label: ''}]
  const wrapper = await mountPage()
  mediaDevices.getUserMedia.mockImplementation(async () => {
    devices = [usbMic]
    return {getTracks: () => [track]}
  })
  await button('Allow access to devices').trigger('click')
  await flushPromises()
  expect(titles(wrapper, 'Microphone')).toEqual(['System default', 'USB mic'])
  expect(document.body.textContent).not.toContain('Allow access to devices')
})

test('a browser that cannot choose the output still offers the microphone and the button', async () => {
  devices = [{...usbMic, label: ''}]
  const pinia = useTestPinia()
  usePreferencesStore().sinkSupported = false
  const {wrapper} = await mountApp(PreferencesSettings, {pinia})
  expect(document.body.textContent).toContain('This browser does not allow choosing the audio output.')
  expect(document.body.textContent).toContain('Allow access to devices')
  expect(select(wrapper, 'Audio output').props('disabled')).toBe(true)
  expect(select(wrapper, 'Microphone').props('disabled')).toBeFalsy()
})

const level = () => document.body.querySelector('.microphone-level')!.getAttribute('aria-valuenow')

test('the microphone test shows the input level without sending or playing it', async () => {
  const wrapper = await mountPage()
  const store = usePreferencesStore()
  await store.chooseInput('usb')
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(mediaDevices.getUserMedia).toHaveBeenCalledWith({audio: store.microphoneConstraints()})
  expect(mediaDevices.getUserMedia.mock.calls[0][0].audio.deviceId).toEqual({exact: 'usb'})
  expect(context.source.connect).toHaveBeenCalledTimes(1)
  expect(context.source.connect).not.toHaveBeenCalledWith(context.destination)
  expect(document.querySelector('audio')).toBeNull()
  signal(0.5)
  vi.advanceTimersByTime(200)
  await flushPromises()
  expect(level()).toBe('100')
  expect(wrapper.text()).toContain('Stop test')
})

test('a suspended audio context is resumed for the test', async () => {
  context.state = 'suspended'
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(context.resume).toHaveBeenCalledTimes(1)
  signal(0.5)
  vi.advanceTimersByTime(200)
  await flushPromises()
  expect(level()).toBe('100')
})

test('an audio context that does not start ends the test with a message', async () => {
  context.state = 'suspended'
  context.resume.mockRejectedValue(new Error('not allowed'))
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('The microphone could not be opened.')
  expect(track.stop).toHaveBeenCalledTimes(1)
})

test('a second click stops the tracks and the audio context', async () => {
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  await button('Stop test').trigger('click')
  await flushPromises()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(context.close).toHaveBeenCalledTimes(1)
  expect(document.body.textContent).toContain('Test microphone')
})

test('leaving the page stops the microphone test', async () => {
  const wrapper = await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  wrapper.unmount()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(context.close).toHaveBeenCalledTimes(1)
})

test('a microphone that answers after the page was left is stopped at once', async () => {
  let answer: (stream: object) => void = () => {}
  mediaDevices.getUserMedia.mockReturnValue(new Promise((resolve) => { answer = resolve }))
  const wrapper = await mountPage()
  await button('Test microphone').trigger('click')
  wrapper.unmount()
  answer({getTracks: () => [track]})
  await flushPromises()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(AudioContext).not.toHaveBeenCalled()
})

test('a microphone that answers after the test was stopped is stopped at once', async () => {
  let answer: (stream: object) => void = () => {}
  mediaDevices.getUserMedia.mockReturnValue(new Promise((resolve) => { answer = resolve }))
  await mountPage()
  await button('Test microphone').trigger('click')
  await button('Stop test').trigger('click')
  answer({getTracks: () => [track]})
  await flushPromises()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(AudioContext).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('Test microphone')
})

test('a refused microphone gives a short message', async () => {
  mediaDevices.getUserMedia.mockRejectedValue(Object.assign(new Error('no'), {name: 'NotAllowedError'}))
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('Microphone access was refused.')
  expect(document.body.textContent).toContain('Test microphone')
})

test('a missing microphone gives a short message', async () => {
  mediaDevices.getUserMedia.mockRejectedValue(Object.assign(new Error('none'), {name: 'NotFoundError'}))
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('No microphone found.')
})

test('another failure says the microphone could not be opened', async () => {
  mediaDevices.getUserMedia.mockRejectedValue(new Error('busy'))
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('The microphone could not be opened.')
})

test('choosing another microphone during the test restarts it on that one', async () => {
  await mountPage()
  const store = usePreferencesStore()
  await button('Test microphone').trigger('click')
  await flushPromises()
  await store.chooseInput('laptop')
  await flushPromises()
  expect(track.stop).toHaveBeenCalledTimes(1)
  expect(context.close).toHaveBeenCalledTimes(1)
  expect(mediaDevices.getUserMedia).toHaveBeenCalledTimes(2)
  expect(mediaDevices.getUserMedia.mock.calls[1][0].audio.deviceId).toEqual({exact: 'laptop'})
  expect(document.body.textContent).toContain('Stop test')
})

test('the test needs no microphone support to be offered safely', async () => {
  vi.stubGlobal('navigator', {userAgent: ''})
  await mountPage()
  await button('Test microphone').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('The microphone could not be opened.')
})
