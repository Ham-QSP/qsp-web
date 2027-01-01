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

import {afterEach, beforeEach, expect, test, vi} from 'vitest'
import {useTestPinia} from '../support/app'

type Device = {kind: string, deviceId: string, label: string}

const speakers: Device = {kind: 'audiooutput', deviceId: 'speakers', label: 'Speakers'}
const headset: Device = {kind: 'audiooutput', deviceId: 'headset', label: 'Headset'}

let devices: Device[]
let mediaDevices: EventTarget & {enumerateDevices: ReturnType<typeof vi.fn>, getUserMedia: ReturnType<typeof vi.fn>}

beforeEach(() => {
  // The store keeps a state in its module: each test loads it anew
  vi.resetModules()
  localStorage.clear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  devices = [speakers, headset]
  mediaDevices = Object.assign(new EventTarget(), {
    enumerateDevices: vi.fn(async () => devices),
    getUserMedia: vi.fn(),
  })
  vi.stubGlobal('navigator', {mediaDevices})
  useTestPinia()
})

afterEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
})

async function load() {
  const {usePreferencesStore} = await import('@/stores/preferences')
  const store = usePreferencesStore()
  store.sinkSupported = true
  return store
}

/** An audio element of a remote track, with the outputs it was told to use. */
function player(fails: string[] = []) {
  const element = document.createElement('audio')
  const setSinkId = vi.fn(async (id: string) => {
    if (fails.includes(id)) throw new Error('unusable')
  })
  Object.assign(element, {setSinkId})
  let tracks = document.getElementById('remoteTracks')
  if (!tracks) {
    tracks = document.body.appendChild(document.createElement('div'))
    tracks.id = 'remoteTracks'
  }
  tracks.appendChild(element)
  return {element, setSinkId}
}

const stored = (outputHistory: string[]) => localStorage.setItem('qsp:preferences',
  JSON.stringify({version: 1, knownOutputs: [speakers, headset], outputHistory}))

test('the stored choice is applied when its output is present', async () => {
  stored(['headset'])
  const {setSinkId} = player()
  const store = await load()
  await store.start()
  expect(store.activeOutputId).toBe('headset')
  expect(store.labelsAvailable).toBe(true)
  expect(setSinkId).toHaveBeenLastCalledWith('headset')
})

test('the default output is used when the chosen one is not there', async () => {
  stored(['headset'])
  devices = [speakers]
  const store = await load()
  await store.start()
  expect(store.activeOutputId).toBe('')
})

test('a choice is remembered', async () => {
  const store = await load()
  await store.start()
  await store.chooseOutput('speakers')
  expect(store.activeOutputId).toBe('speakers')
  expect(JSON.parse(localStorage.getItem('qsp:preferences')!).outputHistory).toEqual(['speakers'])
})

test('plugging the chosen output back switches to it', async () => {
  stored(['headset'])
  devices = [speakers]
  const {setSinkId} = player()
  const store = await load()
  await store.start()
  devices = [speakers, headset]
  mediaDevices.dispatchEvent(new Event('devicechange'))
  await vi.waitFor(() => expect(setSinkId).toHaveBeenLastCalledWith('headset'))
})

test('an output that fails falls back to the default until the devices change', async () => {
  stored(['headset'])
  const {setSinkId} = player(['headset'])
  const store = await load()
  await store.start()
  await vi.waitFor(() => expect(store.failedOutputIds).toEqual(['headset']))
  expect(store.activeOutputId).toBe('')
  expect(setSinkId).toHaveBeenLastCalledWith('')
  mediaDevices.dispatchEvent(new Event('devicechange'))
  expect(store.failedOutputIds).toEqual([])
})

test('a default output that fails too is only logged', async () => {
  const {element} = player([''])
  const store = await load()
  await expect(store.applyOutput(element)).resolves.toBeUndefined()
})

test('a browser that cannot choose an output is left alone', async () => {
  const {element, setSinkId} = player()
  const store = await load()
  store.sinkSupported = false
  await store.applyOutput(element)
  expect(setSinkId).not.toHaveBeenCalled()
})

test('a refused permission is said', async () => {
  mediaDevices.getUserMedia.mockRejectedValue(new Error('denied'))
  const store = await load()
  await store.requestDevicePermission()
  expect(store.permissionDenied).toBe(true)
  expect(mediaDevices.enumerateDevices).not.toHaveBeenCalled()
})

test('a granted permission stops the microphone and lists the outputs', async () => {
  const stop = vi.fn()
  mediaDevices.getUserMedia.mockResolvedValue({getTracks: () => [{stop}]})
  const store = await load()
  await store.requestDevicePermission()
  expect(stop).toHaveBeenCalled()
  expect(store.permissionDenied).toBe(false)
  expect(store.presentOutputs.map((output) => output.deviceId)).toEqual(['speakers', 'headset'])
})

test('an older enumeration that ends last is dropped', async () => {
  let answerFirst: (value: Device[]) => void = () => {}
  mediaDevices.enumerateDevices.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))
  const store = await load()
  const first = store.refreshDevices()
  await store.refreshDevices()
  answerFirst([speakers])
  await first
  expect(store.presentOutputs).toHaveLength(2)
})

test('starting twice listens once', async () => {
  const listen = vi.spyOn(mediaDevices, 'addEventListener')
  const store = await load()
  await store.start()
  await store.start()
  expect(listen).toHaveBeenCalledTimes(1)
})

test('nothing breaks without media devices', async () => {
  vi.stubGlobal('navigator', {})
  const store = await load()
  await store.start()
  await store.refreshDevices()
  await store.requestDevicePermission()
  expect(store.presentOutputs).toEqual([])
})

test('a storage that cannot be read or written, and a failed listing, are only logged', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  const store = await load()
  await store.start()
  await store.chooseOutput('speakers')
  expect(store.activeOutputId).toBe('speakers')
  mediaDevices.enumerateDevices.mockRejectedValue(new Error('no'))
  await expect(store.refreshDevices()).resolves.toBeUndefined()
})

const usbMic: Device = {kind: 'audioinput', deviceId: 'usb', label: 'USB mic'}
const laptopMic: Device = {kind: 'audioinput', deviceId: 'laptop', label: 'Laptop mic'}

const storedInputs = (inputHistory: string[], extra: object = {}) => localStorage.setItem('qsp:preferences',
  JSON.stringify({version: 1, knownOutputs: [speakers, headset], outputHistory: ['headset'],
    knownInputs: [usbMic, laptopMic], inputHistory, ...extra}))
const saved = () => JSON.parse(localStorage.getItem('qsp:preferences')!)

test('preferences stored before the microphone keep their output', async () => {
  stored(['headset'])
  devices = [speakers, headset, usbMic]
  const store = await load()
  await store.start()
  expect(store.activeOutputId).toBe('headset')
  expect(store.activeInputId).toBe('')
  expect(store.micGainDb).toBe(0)
  expect(saved()).toMatchObject({version: 1, outputHistory: ['headset']})
})

test('an invalid microphone choice does not lose the output', async () => {
  storedInputs([3], {micGainDb: 'loud'})
  const store = await load()
  await store.start()
  expect(store.activeOutputId).toBe('headset')
  expect(store.inputHistory).toEqual([])
  expect(store.micGainDb).toBe(0)
})

test('the last chosen microphone present is used', async () => {
  storedInputs(['usb', 'laptop'])
  devices = [speakers, usbMic, laptopMic]
  const store = await load()
  await store.start()
  expect(store.presentInputs.map((input) => input.deviceId)).toEqual(['usb', 'laptop'])
  expect(store.activeInputId).toBe('usb')
})

test('an unplugged microphone falls back and comes back', async () => {
  storedInputs(['usb', 'laptop'])
  devices = [laptopMic]
  const store = await load()
  await store.start()
  expect(store.activeInputId).toBe('laptop')
  devices = [laptopMic, usbMic]
  mediaDevices.dispatchEvent(new Event('devicechange'))
  await vi.waitFor(() => expect(store.activeInputId).toBe('usb'))
  devices = []
  mediaDevices.dispatchEvent(new Event('devicechange'))
  await vi.waitFor(() => expect(store.activeInputId).toBe(''))
})

test('the microphone can be chosen where the output cannot', async () => {
  devices = [usbMic]
  const store = await load()
  store.sinkSupported = false
  await store.start()
  await store.chooseInput('usb')
  expect(store.activeInputId).toBe('usb')
  expect(saved().inputHistory).toEqual(['usb'])
  expect(saved().knownInputs).toEqual([{deviceId: 'usb', label: 'USB mic'}])
})

test('choosing a microphone leaves the output alone', async () => {
  stored(['headset'])
  devices = [speakers, headset, usbMic]
  const store = await load()
  await store.start()
  await store.chooseInput('usb')
  expect(store.activeOutputId).toBe('headset')
  expect(saved().outputHistory).toEqual(['headset'])
})

test('the constraints name the chosen microphone', async () => {
  storedInputs(['usb'])
  devices = [usbMic]
  const store = await load()
  await store.start()
  expect(store.microphoneConstraints()).toEqual({
    echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: {exact: 'usb'},
  })
})

test('the system default names none', async () => {
  storedInputs(['usb'])
  devices = []
  const store = await load()
  await store.start()
  const constraints = store.microphoneConstraints()
  expect(constraints).toEqual({echoCancellation: false, noiseSuppression: false, autoGainControl: false})
  expect(constraints).not.toHaveProperty('deviceId')
})

test('the microphone gain is kept within its range and remembered', async () => {
  const store = await load()
  await store.start()
  store.setMicGain(-6)
  expect(saved().micGainDb).toBe(-6)
  store.setMicGain(35)
  expect(store.micGainDb).toBe(20)
  store.setMicGain(-99)
  expect(store.micGainDb).toBe(-20)
  store.setMicGain(Number.NaN)
  expect(store.micGainDb).toBe(0)
})

test('the names of microphones count as granted access', async () => {
  devices = [usbMic]
  const store = await load()
  await store.start()
  expect(store.labelsAvailable).toBe(true)
  devices = [{...usbMic, label: ''}]
  await store.refreshDevices()
  expect(store.labelsAvailable).toBe(false)
})
