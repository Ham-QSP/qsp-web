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
import {flushPromises} from '@vue/test-utils'
import {CONTEXT_START_TIMEOUT_MS, Microphone} from '@/rig/microphone'
import {installFakeMicrophone} from './support/microphone'

const constraints = {echoCancellation: false}
let browser: ReturnType<typeof installFakeMicrophone>
let microphone: Microphone
let lost: ReturnType<typeof vi.fn<() => void>>

beforeEach(() => {
  browser = installFakeMicrophone()
  microphone = new Microphone()
  lost = vi.fn<() => void>()
  microphone.onlost = lost
})

test('the voice goes through the gain to the track that is sent, muted at first', async () => {
  const {track, prompted} = await microphone.open(constraints, 20)
  const [context] = browser.contexts
  expect(browser.getUserMedia).toHaveBeenCalledWith({audio: constraints})
  expect(context.source.connect).toHaveBeenCalledWith(context.gain)
  expect(context.gain.connect).toHaveBeenCalledWith(context.streamDestination)
  expect(context.gain.gain.value).toBeCloseTo(10)
  expect(track).toBe(context.sent)
  expect(track.enabled).toBe(false)
  expect(prompted).toBe(false)
  expect(microphone.ready).toBe(true)
})

test('it is heard only while it is live', async () => {
  const {track} = await microphone.open(constraints, 0)
  microphone.setLive(true)
  expect(track.enabled).toBe(true)
  microphone.setLive(false)
  expect(track.enabled).toBe(false)
})

test('the gain changes at once', async () => {
  await microphone.open(constraints, 0)
  microphone.setGain(-20)
  expect(browser.contexts[0].gain.gain.value).toBeCloseTo(0.1)
})

test.each([
  ['granted', false],
  ['prompt', true],
] as const)('the permission %s tells whether the browser asked', async (permission, prompted) => {
  browser.permission = permission
  expect(await microphone.open(constraints, 0)).toMatchObject({prompted})
})

test.each([
  ['known, it had not to ask', 'USB mic', false],
  ['hidden, it is taken as asked', '', true],
])('without an answer about the permission, and the names %s', async (_, label, prompted) => {
  browser.permission = null
  browser.devices = [{kind: 'audioinput', deviceId: 'usb', label}]
  expect(await microphone.open(constraints, 0)).toMatchObject({prompted})
})

test('the same microphone is opened once', async () => {
  const first = await microphone.open(constraints, 0)
  expect(await microphone.open({...constraints}, 0)).toEqual({track: first.track, prompted: false})
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
})

test('two requests at the same time ask the browser once', async () => {
  browser.permission = 'prompt'
  const [first, second] = await Promise.all([microphone.open(constraints, 0), microphone.open(constraints, 0)])
  expect(second).toEqual(first)
  expect(second.prompted).toBe(true)
  expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
})

test('another microphone replaces the first one', async () => {
  await microphone.open(constraints, 0)
  const {track} = await microphone.open({deviceId: {exact: 'laptop'}}, 0)
  expect(browser.tracks[0].readyState).toBe('ended')
  expect(browser.contexts[0].state).toBe('closed')
  expect(track).toBe(browser.contexts[1].sent)
  expect(lost).not.toHaveBeenCalled()
})

test('a microphone that is unplugged is told, and opened again the next time', async () => {
  await microphone.open(constraints, 0)
  browser.tracks[0].unplug()
  expect(lost).toHaveBeenCalledTimes(1)
  expect(microphone.ready).toBe(false)
  await microphone.open(constraints, 0)
  expect(browser.getUserMedia).toHaveBeenCalledTimes(2)
})

test('an audio context stopped by the system is a loss while live only', async () => {
  await microphone.open(constraints, 0)
  browser.contexts[0].becomes('suspended')
  expect(lost).not.toHaveBeenCalled()
  await microphone.open(constraints, 0)
  expect(browser.contexts[0].state).toBe('running')
  microphone.setLive(true)
  browser.contexts[0].becomes('interrupted')
  expect(lost).toHaveBeenCalledTimes(1)
})

test('a suspended audio context is resumed', async () => {
  browser.contextState = 'suspended'
  await microphone.open(constraints, 0)
  expect(browser.contexts[0].state).toBe('running')
})

test('an audio context that does not run is a failure', async () => {
  vi.useFakeTimers()
  try {
    browser.contextState = 'suspended'
    const context = browser.contexts
    browser.onresume = () => {}
    const refused = expect(microphone.open(constraints, 0)).rejects.toThrow('audio context')
    await vi.advanceTimersByTimeAsync(CONTEXT_START_TIMEOUT_MS)
    await refused
    expect(context[0].state).toBe('closed')
    expect(browser.tracks[0].readyState).toBe('ended')
    expect(microphone.ready).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})

test('closing stops everything, without telling a loss', async () => {
  const {track} = await microphone.open(constraints, 0)
  microphone.close()
  expect(browser.tracks[0].readyState).toBe('ended')
  expect(track.readyState).toBe('ended')
  expect(browser.contexts[0].state).toBe('closed')
  expect(microphone.ready).toBe(false)
  expect(lost).not.toHaveBeenCalled()
})

test('a microphone that answers after it was closed is stopped at once', async () => {
  const request = browser.hold()
  const refused = expect(microphone.open(constraints, 0)).rejects.toThrow()
  await flushPromises()
  microphone.close()
  request.grant()
  await refused
  expect(browser.tracks[0].readyState).toBe('ended')
  expect(microphone.ready).toBe(false)
})

test('a refused microphone leaves nothing open', async () => {
  const request = browser.hold()
  const refused = expect(microphone.open(constraints, 0)).rejects.toMatchObject({name: 'NotAllowedError'})
  await flushPromises()
  request.refuse('NotAllowedError')
  await refused
  expect(browser.contexts[0].state).toBe('closed')
})
