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

import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest'
import {RigTransmitAction, RigTransmitEnd, RigTransmitState} from '@ham-qsp/proto-files'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore} from '@/stores/agentControl'
import {usePreferencesStore} from '@/stores/preferences'
import {CONFIRMATION_LIMIT_MS, MICROPHONE_READY, useTransmitStore, VOICE_TAIL_MS} from '@/stores/transmit'
import {WORKER_START_TIMEOUT_MS} from '@/rig/keepAlive'
import {useTestPinia} from '../support/app'
import {fakeDataChannel, transceiverBytes} from '../support/agent'
import {type Device, installFakeMicrophone, installFakeWorker} from '../support/microphone'
import {FakeSender} from '../support/webrtc'

const {START, KEEP_ALIVE, STOP, TUNE} = RigTransmitAction
const {RECEIVE, TRANSMIT} = RigTransmitState

let store: ReturnType<typeof useTransmitStore>
let control: ReturnType<typeof useAgentControlStore>
let agent: ReturnType<typeof fakeDataChannel>
let browser: ReturnType<typeof installFakeMicrophone>
let clock: ReturnType<typeof installFakeWorker>
let workers: ReturnType<typeof installFakeWorker>['workers']
let sender: FakeSender

beforeEach(async () => {
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date']})
  for (const level of ['log', 'debug', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  localStorage.clear()
  browser = installFakeMicrophone()
  clock = installFakeWorker()
  workers = clock.workers
  useTestPinia()
  store = useTransmitStore()
  control = useAgentControlStore()
  agent = fakeDataChannel()
  control.registerDataChannel(agent.channel)
  control.transceiverCapabilities = {transmit: {allowed: true, timeLimitSeconds: 180, tune: true, levels: {}, functions: {}}} as never
  sender = new FakeSender()
  useAgentConnectionStore().audioSender = sender as never
  await usePreferencesStore().refreshDevices()
})

afterEach(() => {
  store.$dispose()
  vi.useRealTimers()
})

/** The transmit commands the agent received, in order. */
const sent = () => agent.sent().flatMap(({message}) => {
  const said = message.case === 'transceiver' ? message.value.transceiverMessage : undefined
  return said?.case === 'transmitCommandMessage' ? [said.value.action] : []
})
/** Those without the keep-alives. */
const orders = () => sent().filter((action) => action !== KEEP_ALIVE)
const says = (value: object) => control.messageReceived(transceiverBytes({case: 'transmitStateMessage', value}))
const onTheAir = () => says({state: TRANSMIT, own: true})
const settled = () => vi.advanceTimersByTimeAsync(0)
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Whether a tick of the worker sends a keep-alive. */
const keptAlive = () => {
  const before = sent().length
  workers.forEach((worker) => worker.tick())
  return sent().slice(before).includes(KEEP_ALIVE)
}
const live = () => browser.contexts.some((context) => context.sent.enabled && context.sent.readyState === 'live')

async function hold() {
  store.press()
  await settled()
}

/** On the air, confirmed by the agent, the button held. */
async function transmitting() {
  await hold()
  await onTheAir()
  expect(orders()).toEqual([START])
}

/** On the air, confirmed by the agent, the button released: a short press. */
async function latched() {
  await transmitting()
  store.release()
}

/** The same, after another transmission. */
async function latchedAgain() {
  await hold()
  await onTheAir()
  store.release()
}

function expectAtRest() {
  expect(keptAlive()).toBe(false)
  expect(live()).toBe(false)
}

describe('the microphone', () => {
  test('the chosen microphone is opened', async () => {
    await usePreferencesStore().chooseInput('laptop')
    await hold()
    expect(browser.getUserMedia).toHaveBeenCalledExactlyOnceWith({audio: {
      deviceId: {exact: 'laptop'}, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
    }})
    expect(sender.track).toBe(browser.contexts[0].sent)
    expect(sent()).toEqual([START])
    expect(live()).toBe(true)
  })

  test('a microphone chosen meanwhile is used at the next press', async () => {
    await transmitting()
    await usePreferencesStore().chooseInput('laptop')
    await settled()
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
    await wait(1000)
    store.release()
    await wait(VOICE_TAIL_MS)
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(browser.getUserMedia.mock.calls[1][0].audio.deviceId).toEqual({exact: 'laptop'})
    expect(sender.track).toBe(browser.contexts[1].sent)
    expect(orders()).toEqual([START, STOP, START])
  })

  test('a microphone unplugged on the air stops the transmission', async () => {
    await latched()
    browser.tracks[0].unplug()
    expect(sent()).toEqual([START, STOP])
    expect(store.error).toMatch(/microphone/i)
    expectAtRest()
    await wait(1000)
    expect(orders()).toEqual([START, STOP])
  })

  test('a microphone unplugged at receive says nothing, and is opened again', async () => {
    await latched()
    store.press()
    await wait(VOICE_TAIL_MS)
    browser.tracks[0].unplug()
    expect(store.error).toBeNull()
    await hold()
    expect(browser.getUserMedia).toHaveBeenCalledTimes(2)
    expect(orders()).toEqual([START, STOP, START])
  })

  test('a release during the microphone request never transmits', async () => {
    const request = browser.hold()
    await hold()
    store.release()
    expect(store.error).toBeNull()
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(store.error).toBe(MICROPHONE_READY)
    expectAtRest()
  })

  test.each(['cancel', 'stopNow'] as const)('%s during the microphone request never transmits', async (stop) => {
    const request = browser.hold()
    await hold()
    store[stop]()
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
    expectAtRest()
  })

  test('a release while the track is being given to the connection never transmits', async () => {
    let done!: () => void
    sender.ready = new Promise((resolve) => { done = resolve })
    await hold()
    expect(sent()).toEqual([])
    store.release()
    done()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(store.error).toBe(MICROPHONE_READY)
  })

  test('the first press only asks for the microphone', async () => {
    browser.permission = 'prompt'
    await hold()
    expect(sent()).toEqual([])
    expect(store.error).toBe(MICROPHONE_READY)
    expectAtRest()
    // The button is still held: its release is nothing
    await wait(1000)
    store.release()
    await wait(1000)
    expect(sent()).toEqual([])
    await hold()
    expect(sent()).toEqual([START])
    expect(store.error).toBeNull()
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
  })

  test('a press while the browser still asks does not transmit either', async () => {
    browser.permission = 'prompt'
    const request = browser.hold()
    await hold()
    store.release()
    await hold()
    request.grant()
    await settled()
    expect(sent()).toEqual([])
    expect(store.error).toBe(MICROPHONE_READY)
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1)
  })

  test('the chosen microphone is found once the permission gives the names', async () => {
    const preferences = usePreferencesStore()
    const named = browser.devices
    browser.permission = 'prompt'
    browser.devices = [{kind: 'audioinput', deviceId: '', label: ''}]
    await preferences.refreshDevices()
    await preferences.chooseInput('usb')
    const request = browser.hold()
    await hold()
    browser.devices = named
    request.grant()
    await settled()
    expect(browser.getUserMedia.mock.calls.map(([{audio}]) => audio.deviceId)).toEqual([undefined, {exact: 'usb'}])
    expect(browser.tracks[0].readyState).toBe('ended')
    expect(sender.track).toBe(browser.contexts[1].sent)
    expect(sent()).toEqual([])
  })

  test.each([
    ['NotAllowedError', 'Microphone access was refused.'],
    ['NotFoundError', 'No microphone found.'],
    ['NotReadableError', 'The microphone could not be opened.'],
  ])('a microphone that fails with %s gives a message, and nothing is sent', async (name, message) => {
    const request = browser.hold()
    await hold()
    request.refuse(name)
    await settled()
    expect(store.error).toBe(message)
    expect(sent()).toEqual([])
    expectAtRest()
    // The next press tries again
    await hold()
    expect(sent()).toEqual([START])
  })

  test('a track the connection refuses gives a message, and nothing is sent', async () => {
    sender.ready = Promise.reject(new Error('closed'))
    await hold()
    expect(store.error).not.toBeNull()
    expect(sent()).toEqual([])
    expectAtRest()
  })

  test('a microphone lost while it is given to the connection does not transmit', async () => {
    let done!: () => void
    sender.ready = new Promise((resolve) => { done = resolve })
    await hold()
    browser.tracks[0].unplug()
    done()
    await settled()
    expect(sent()).toEqual([])
    expect(store.error).toMatch(/microphone/i)
  })

  test('it is muted at receive, and the gain follows the preference', async () => {
    usePreferencesStore().setMicGain(20)
    await latched()
    expect(browser.contexts[0].gain.gain.value).toBeCloseTo(10)
    usePreferencesStore().setMicGain(-20)
    expect(browser.contexts[0].gain.gain.value).toBeCloseTo(0.1)
    store.press()
    await wait(VOICE_TAIL_MS)
    expect(live()).toBe(false)
    expect(browser.tracks[0].readyState).toBe('live')
  })
})

describe('the end of a transmission', () => {
  test('the stop goes out 150 ms after the release, the voice and the keep alive with it', async () => {
    await transmitting()
    await wait(1000)
    store.release()
    await wait(149)
    expect(orders()).toEqual([START])
    expect(live()).toBe(true)
    workers[0].tick()
    expect(sent().at(-1)).toBe(KEEP_ALIVE)
    await wait(1)
    expect(orders()).toEqual([START, STOP])
    expectAtRest()
    workers[0].tick()
    expect(sent().at(-1)).toBe(STOP)
  })

  test('a late timer of a page in the background does not hold the stop back', async () => {
    await transmitting()
    store.cancel()
    const now = performance.now()
    vi.spyOn(performance, 'now').mockReturnValue(now + VOICE_TAIL_MS)
    workers[0].tick()
    expect(sent()).toEqual([START, STOP])
    await wait(1000)
    expect(sent()).toEqual([START, STOP])
  })

  test('a short press stays on the air until the next press', async () => {
    await latched()
    await wait(60_000)
    expect(orders()).toEqual([START])
    store.cancel()
    await wait(1000)
    expect(orders()).toEqual([START])
    store.press()
    store.release()
    await wait(VOICE_TAIL_MS)
    expect(orders()).toEqual([START, STOP])
  })

  test('a press during the end of the voice goes on with the same transmission', async () => {
    await transmitting()
    await wait(1000)
    store.release()
    await wait(100)
    await hold()
    await wait(1000)
    expect(orders()).toEqual([START])
    expect(keptAlive()).toBe(true)
    expect(live()).toBe(true)
    store.release()
    await wait(VOICE_TAIL_MS)
    expect(orders()).toEqual([START, STOP])
    expectAtRest()
  })

  test('stopNow does not wait', async () => {
    await latched()
    store.stopNow()
    expect(sent()).toEqual([START, STOP])
    expectAtRest()
    store.stopNow()
    expect(sent()).toEqual([START, STOP])
  })

  test('stopNow during the end of the voice stops once', async () => {
    await transmitting()
    store.cancel()
    store.stopNow()
    await wait(1000)
    expect(sent()).toEqual([START, STOP])
  })

  test('pagehide stops the transmission at once', async () => {
    await latched()
    window.dispatchEvent(new Event('pagehide'))
    expect(sent()).toEqual([START, STOP])
    expectAtRest()
  })

  test('a transmission the agent never confirmed is stopped all the same', async () => {
    await hold()
    await wait(1000)
    store.release()
    await wait(VOICE_TAIL_MS)
    expect(orders()).toEqual([START, STOP])
  })

  test('a control channel that closes puts everything at rest and closes the microphone', async () => {
    await latched()
    control.unregisterDataChannel()
    expectAtRest()
    expect(browser.tracks[0].readyState).toBe('ended')
  })

  test('a disconnection during the microphone request leaves it closed', async () => {
    const request = browser.hold()
    await hold()
    store.disconnect()
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(store.error).toBeNull()
    expect(browser.tracks[0].readyState).toBe('ended')
  })
})

describe('the keep alive', () => {
  test('the keep alive runs in a worker', async () => {
    await latched()
    expect(workers).toHaveLength(1)
    expect(String(workers[0].url)).toContain('keepAlive.worker')
    expect(workers[0].options).toEqual({type: 'module'})
    workers[0].tick()
    workers[0].tick()
    expect(sent()).toEqual([START, KEEP_ALIVE, KEEP_ALIVE])
  })

  test('the worker ticks every 250 ms', async () => {
    vi.useFakeTimers({toFake: ['setInterval', 'clearInterval']})
    const post = vi.spyOn(self, 'postMessage').mockImplementation(() => {})
    await import('@/rig/keepAlive.worker')
    // At once: this says that it runs
    expect(post).toHaveBeenCalledTimes(1)
    post.mockClear()
    vi.advanceTimersByTime(1000)
    expect(post).toHaveBeenCalledTimes(4)
  })

  test('without a worker nothing is transmitted', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('blocked') } })
    await hold()
    expect(sent()).toEqual([])
    expect(store.error).not.toBeNull()
    expect(live()).toBe(false)
  })

  test('a worker that fails stops the transmission', async () => {
    await latched()
    workers[0].onerror!({message: 'not found'})
    expect(sent()).toEqual([START, STOP])
    expect(store.error).not.toBeNull()
    expectAtRest()
  })
})

describe('what the agent says', () => {
  test.each([
    ['the time limit', {state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT}, 'Transmission stopped: time limit reached'],
    ['an end nobody asked here', {state: RECEIVE, end: RigTransmitEnd.RELEASED}, 'Transmission stopped by the station'],
    ['another client on the air', {state: TRANSMIT, own: false}, 'Transmission stopped by the station'],
  ])('%s puts a held transmission at rest, without a new start', async (_, message, error) => {
    await transmitting()
    await says(message)
    expectAtRest()
    expect(store.error).toBe(error)
    await wait(1000)
    store.release()
    await wait(1000)
    expect(sent()).toEqual([START])
    await hold()
    expect(orders()).toEqual([START, START])
  })

  test('a refusal puts it at rest, with its cause', async () => {
    await hold()
    await says({state: RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
    expect(store.error).toBe('The radio is busy')
    expectAtRest()
    await wait(1000)
    store.release()
    await wait(1000)
    expect(sent()).toEqual([START])
  })

  test('the same refusal twice is told twice', async () => {
    for (let i = 0; i < 2; i++) {
      await hold()
      expect(store.error).toBeNull()
      await says({state: TRANSMIT, own: false, end: RigTransmitEnd.REFUSED_BUSY})
      expect(store.error).toBe('The radio is busy')
      expectAtRest()
    }
  })

  test('a radio that fails to transmit puts it at rest', async () => {
    await hold()
    await says({state: RECEIVE, end: RigTransmitEnd.RIG_ERROR})
    expect(store.error).toBe('The radio failed to transmit')
    expectAtRest()
  })

  test('the transmission of another client never moves the gesture', async () => {
    await says({state: TRANSMIT, own: false})
    await hold()
    await says({state: RECEIVE, own: false, end: RigTransmitEnd.TIME_LIMIT})
    expect(store.error).toBeNull()
    expect(keptAlive()).toBe(true)
    await onTheAir()
    store.release()
    await wait(1000)
    expect(orders()).toEqual([START])
    expect(keptAlive()).toBe(true)
  })

  test('the late end of the previous transmission does not cut the new one', async () => {
    await latched()
    store.stopNow()
    await hold()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    expect(keptAlive()).toBe(true)
    await onTheAir()
    expect(keptAlive()).toBe(true)
    expect(orders()).toEqual([START, STOP, START])
  })

  describe('a time limit that crosses the stop, after a new press', () => {
    async function crossed() {
      await latched()
      store.stopNow()
      await latchedAgainUnconfirmed()
      await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
    }

    async function latchedAgainUnconfirmed() {
      await hold()
      store.release()
    }

    test('is the end of the previous transmission: the new one goes on', async () => {
      await crossed()
      expect(orders()).toEqual([START, STOP, START])
      expect(store.error).toBeNull()
      await onTheAir()
      expect(keptAlive()).toBe(true)
      expect(live()).toBe(true)
      // Its own end is not taken for an older one
      await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
      expect(orders()).toEqual([START, STOP, START])
      expectAtRest()
    })

    test('a new one never confirmed is still stopped after 3 s', async () => {
      await crossed()
      await wait(CONFIRMATION_LIMIT_MS)
      keptAlive()
      expect(orders()).toEqual([START, STOP, START, STOP])
      expectAtRest()
    })

    test('a new one refused is still dropped', async () => {
      await crossed()
      await says({state: RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
      expect(store.error).toBe('The radio is busy')
      expectAtRest()
    })
  })

  test('a transmission nobody holds any more is stopped', async () => {
    await onTheAir()
    expect(sent()).toEqual([STOP])
  })
})

describe('the tuning', () => {
  test('it is kept alive without the microphone, until the agent says it is done', async () => {
    store.tune()
    await settled()
    expect(sent()).toEqual([TUNE])
    expect(browser.getUserMedia).not.toHaveBeenCalled()
    await says({state: RigTransmitState.TUNE, own: true})
    workers[0].tick()
    expect(sent()).toEqual([TUNE, KEEP_ALIVE])
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    expectAtRest()
    expect(store.error).toBeNull()
  })

  test('a tuning that is over before its state was seen ends too', async () => {
    store.tune()
    await settled()
    expect(sent()).toEqual([TUNE])
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    expectAtRest()
  })

  test('a press during a tuning stops it, and starts nothing', async () => {
    store.tune()
    await settled()
    await hold()
    store.release()
    await wait(1000)
    expect(sent()).toEqual([TUNE, STOP])
    expectAtRest()
  })

  test('it is not asked during a transmission', async () => {
    await latched()
    store.tune()
    await settled()
    expect(sent()).toEqual([START])
  })

  test('the loss of the microphone does not stop it', async () => {
    await latched()
    store.stopNow()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    store.tune()
    await settled()
    browser.tracks[0].unplug()
    expect(sent()).toEqual([START, STOP, TUNE])
    expect(keptAlive()).toBe(true)
  })
})

describe('a press abandoned for a tuning', () => {
  const tuning = () => says({state: RigTransmitState.TUNE, own: true})

  test.each([
    ['granted', (request: ReturnType<typeof browser.hold>) => request.grant()],
    ['refused', (request: ReturnType<typeof browser.hold>) => request.refuse('NotAllowedError')],
  ])('a microphone %s during the tuning leaves it alone', async (_, answer) => {
    browser.permission = 'prompt'
    const request = browser.hold()
    await hold()
    store.release()
    store.tune()
    await settled()
    await tuning()
    answer(request)
    await wait(1000)
    expect(orders()).toEqual([TUNE])
    expect(keptAlive()).toBe(true)
    expect(store.error).toBeNull()
    store.stopNow()
    expect(orders()).toEqual([TUNE, STOP])
  })

  test('a microphone lost during the tuning leaves it alone', async () => {
    let done!: () => void
    sender.ready = new Promise((resolve) => { done = resolve })
    await hold()
    store.release()
    store.tune()
    await settled()
    await tuning()
    browser.tracks[0].unplug()
    done()
    await wait(1000)
    expect(orders()).toEqual([TUNE])
    expect(keptAlive()).toBe(true)
    expect(store.error).toBeNull()
  })

  test('a tuning still waiting for the worker is given up by a press', async () => {
    clock.loads = false
    store.tune()
    await settled()
    store.press()
    store.release()
    workers[0].tick()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(browser.getUserMedia).not.toHaveBeenCalled()
  })
})

describe('an agent that does not answer', () => {
  test.each([
    ['START', START, () => store.press()],
    ['TUNE', TUNE, () => store.tune()],
  ] as const)('%s is given up after the limit, and a late confirmation does not bring it back', async (_, action, ask) => {
    ask()
    await settled()
    await wait(CONFIRMATION_LIMIT_MS - 1)
    expect(keptAlive()).toBe(true)
    await wait(1)
    workers[0].tick()
    expect(orders()).toEqual([action, STOP])
    expect(store.error).toBe('Transmission stopped: the station did not answer')
    expectAtRest()
    store.release()
    await says({state: action === TUNE ? RigTransmitState.TUNE : TRANSMIT, own: true})
    expect(orders()).toEqual([action, STOP, STOP])
    expectAtRest()
  })

  test('a confirmed transmission has no such limit', async () => {
    await latched()
    await wait(CONFIRMATION_LIMIT_MS * 2)
    expect(keptAlive()).toBe(true)
  })
})

describe('a press before the previous request was answered', () => {
  /** Pressed, then stopped, before the agent said anything. */
  async function unanswered() {
    await hold()
    store.stopNow()
    expect(sent()).toEqual([START, STOP])
  }

  test('it is told, and nothing is sent until the first one has ended', async () => {
    await unanswered()
    await hold()
    expect(store.error).toBe('The station is still ending the previous transmission: press again.')
    store.release()
    await onTheAir()
    expectAtRest()
    await hold()
    expect(orders()).not.toContain(TUNE)
    expect(orders().filter((action) => action === START)).toHaveLength(1)
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(orders().at(-1)).toBe(START)
    await onTheAir()
    expect(keptAlive()).toBe(true)
  })

  test('a tuning waits too', async () => {
    await unanswered()
    store.tune()
    await settled()
    expect(sent()).toEqual([START, STOP])
    expect(store.error).toMatch(/still ending/)
  })

  test('the end of another client is not its answer, a refusal is', async () => {
    await says({state: TRANSMIT, own: false})
    await unanswered()
    await says({state: RECEIVE, own: false, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(orders()).toEqual([START, STOP])
    await says({state: RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
    await hold()
    expect(orders()).toEqual([START, STOP, START])
  })

  test('the end of an older transmission is not its answer', async () => {
    const released = {state: RECEIVE, end: RigTransmitEnd.RELEASED}
    await transmitting()
    store.stopNow()
    await hold()
    store.stopNow()
    expect(orders()).toEqual([START, STOP, START, STOP])
    await says(released)
    await hold()
    expect(store.error).toMatch(/still ending/)
    expect(orders()).toHaveLength(4)
    await onTheAir()
    await says(released)
    await hold()
    expect(orders().filter((action) => action === START)).toHaveLength(3)
    await onTheAir()
    expect(keptAlive()).toBe(true)
  })

  test('answers that come after the limit never drop the new transmission without a stop', async () => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    await hold()
    // Those of the first one
    await onTheAir()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    expect(orders()).toEqual([START, STOP, START, STOP])
    expect(store.error).toBe('Transmission stopped by the station')
    expectAtRest()
    // Those of the second one are still to come
    await hold()
    expect(orders()).toHaveLength(4)
    await onTheAir()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(orders().at(-1)).toBe(START)
  })

  test('a refusal that comes after the limit never drops the new transmission without a stop', async () => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    await hold()
    await says({state: RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
    expect(orders()).toEqual([START, STOP, START, STOP])
    expectAtRest()
  })

  /** Dropped by the agent; whether the answer was its own is not sure, so each is stopped too. */
  const requests = {
    'tunings that end by themselves': [TUNE, async () => {
      store.tune()
      await settled()
      await says({state: RigTransmitState.TUNE, own: true})
      await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    }],
    refusals: [START, async () => {
      await hold()
      await says({state: RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
      store.release()
    }],
    'transmissions cut before they were confirmed': [START, async () => {
      await hold()
      await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
      store.release()
    }],
  } as const

  test.each(Object.entries(requests))('an answer that never comes does not hold back later %s', async (_, [action, request]) => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    for (let i = 0; i < 3; i++) {
      await request()
      expect(store.error ?? '').not.toMatch(/still ending/)
      expectAtRest()
    }
    expect(orders()).toEqual([START, STOP, action, STOP, action, STOP, action, STOP])
  })

  test('nor later transmissions, but for the first one', async () => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    for (let i = 0; i < 3; i++) {
      await latchedAgain()
      await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
      if (i === 0) await wait(CONFIRMATION_LIMIT_MS)
    }
    expect(orders()).toEqual([START, STOP, START, STOP, START, STOP, START, STOP])
  })

  test('an end that never comes does not hold back the next transmission after the limit', async () => {
    await latched()
    store.stopNow()
    await wait(CONFIRMATION_LIMIT_MS)
    await latchedAgain()
    await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
    await hold()
    expect(orders()).toEqual([START, STOP, START, STOP, START])
  })

  test('a transmission confirmed while an end was expected no longer holds back the next one after the limit', async () => {
    await latched()
    store.stopNow()
    await latchedAgain()
    await wait(CONFIRMATION_LIMIT_MS)
    await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
    await hold()
    expect(orders()).toEqual([START, STOP, START, STOP, START])
  })

  test('a new connection owes nothing to the previous one', async () => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    await hold()
    const next = fakeDataChannel()
    control.registerDataChannel(next.channel)
    control.transceiverCapabilities = {transmit: {allowed: true, timeLimitSeconds: 180, tune: true, levels: {}, functions: {}}} as never
    agent = next
    await latchedAgain()
    await says({state: RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
    expect(orders()).toEqual([START])
  })

  test('within the limit, a transmission in doubt that ends is stopped, and the next one waits', async () => {
    await latched()
    store.stopNow()
    await latchedAgain()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    expect(orders()).toEqual([START, STOP, START, STOP])
    await hold()
    expect(store.error).toMatch(/still ending/)
    store.release()
    await wait(CONFIRMATION_LIMIT_MS)
    await hold()
    expect(orders()).toEqual([START, STOP, START, STOP, START])
  })

  test('the refusal of a new transmission leaves the end of the previous one to come', async () => {
    await transmitting()
    store.stopNow()
    await hold()
    await says({state: TRANSMIT, own: true, end: RigTransmitEnd.REFUSED_BUSY})
    expect(store.error).toBe('The radio is busy')
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(orders().at(-1)).toBe(START)
    await onTheAir()
    expect(keptAlive()).toBe(true)
  })

  test('without any answer it is possible again after the limit', async () => {
    await unanswered()
    await wait(CONFIRMATION_LIMIT_MS)
    await hold()
    expect(orders()).toEqual([START, STOP, START])
  })
})

describe('a press that can only stop', () => {
  test('it does nothing at rest', async () => {
    expect(store.stop()).toBe(false)
    await wait(1000)
    expect(sent()).toEqual([])
    expect(browser.getUserMedia).not.toHaveBeenCalled()
  })

  test.each([['confirmed', latched], ['not confirmed yet', async () => { await hold(); store.release() }]])(
    'it stops a transmission %s at the end of the voice', async (_, transmit) => {
      await transmit()
      expect(store.stop()).toBe(true)
      expect(orders()).toEqual([START])
      await wait(VOICE_TAIL_MS)
      expect(orders()).toEqual([START, STOP])
      expectAtRest()
    })

  test('a second one during the end of the voice does not start again', async () => {
    await latched()
    store.stop()
    await wait(100)
    expect(store.stop()).toBe(true)
    await wait(50)
    expect(orders()).toEqual([START, STOP])
  })

  test('it stops a tuning at once', async () => {
    store.tune()
    await settled()
    expect(store.stop()).toBe(true)
    expect(sent()).toEqual([TUNE, STOP])
  })

  test('it gives up what waits for the microphone', async () => {
    const request = browser.hold()
    await hold()
    expect(store.stop()).toBe(true)
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
    expectAtRest()
  })
})

describe('the worker', () => {
  test('nothing is sent before it runs', async () => {
    clock.loads = false
    await hold()
    expect(sent()).toEqual([])
    expect(live()).toBe(false)
    workers[0].tick()
    await settled()
    expect(sent()).toEqual([START])
  })

  test('a release while it is loading never transmits', async () => {
    clock.loads = false
    await hold()
    store.release()
    workers[0].tick()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(store.error).toBe(MICROPHONE_READY)
  })

  test.each([
    ['cannot be loaded', async () => { workers[0].onerror!({message: 'not found'}) }],
    ['never answers', async () => { await wait(WORKER_START_TIMEOUT_MS) }],
  ])('one that %s transmits nothing, gives a message, and is tried again', async (_, happens) => {
    clock.loads = false
    await hold()
    await happens()
    await settled()
    expect(sent()).toEqual([])
    expect(store.error).toBe('The transmission could not start.')
    expect(workers[0].terminated).toBe(true)
    clock.loads = true
    await hold()
    expect(workers).toHaveLength(2)
    expect(sent()).toEqual([START])
  })

  test('it serves the whole connection, and ends with it', async () => {
    await latched()
    store.stopNow()
    await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
    await hold()
    expect(orders()).toEqual([START, STOP, START])
    expect(workers).toHaveLength(1)
    expect(workers[0].terminated).toBe(false)
    store.disconnect()
    expect(workers[0].terminated).toBe(true)
  })
})

describe('without what it takes', () => {
  test('a client that may not transmit asks nothing', async () => {
    control.transceiverCapabilities!.transmit!.allowed = false
    await hold()
    store.tune()
    expect(sent()).toEqual([])
    expect(browser.getUserMedia).not.toHaveBeenCalled()
  })

  test('a press stops what is on the air even when the right is gone', async () => {
    await latched()
    control.transceiverCapabilities = null
    store.press()
    await wait(VOICE_TAIL_MS)
    expect(sent()).toEqual([START, STOP])
  })

  test('a new control channel does not take over the transmission of the previous one', async () => {
    await latched()
    const next = fakeDataChannel()
    control.registerDataChannel(next.channel)
    expectAtRest()
    expect(next.sent()).toHaveLength(1)
    expect(next.sent()[0].message.case).toBe('agent')
  })

  test('a right taken back while the microphone opens starts nothing', async () => {
    const request = browser.hold()
    await hold()
    control.transceiverCapabilities!.transmit!.allowed = false
    request.grant()
    await settled()
    expect(sent()).toEqual([])
    expect(store.error).toBe('You are not allowed to transmit on this station')
    expectAtRest()
  })

  test('names that come too late do not let another microphone transmit', async () => {
    const preferences = usePreferencesStore()
    await preferences.chooseInput('usb')
    const named = browser.devices
    browser.devices = [{kind: 'audioinput', deviceId: '', label: ''}]
    await preferences.refreshDevices()
    // The refresh of the press is superseded by one that answers later, with the names
    let answer!: () => void
    const late = new Promise<Device[]>((resolve) => { answer = () => resolve(named) })
    const refresh = preferences.refreshDevices
    vi.spyOn(preferences, 'refreshDevices').mockImplementationOnce(async () => {
      const mine = refresh()
      vi.spyOn(navigator.mediaDevices, 'enumerateDevices').mockReturnValueOnce(late as never)
      void refresh()
      await mine
    })
    clock.loads = false
    await hold()
    answer()
    await settled()
    expect(preferences.activeInputId).toBe('usb')
    workers[0].tick()
    await settled()
    expect(browser.getUserMedia.mock.calls.map(([{audio}]) => audio.deviceId)).toEqual([undefined])
    expect(sent()).toEqual([])
    expect(store.error).toBe('The microphone has changed: press again to transmit.')
    expectAtRest()
    store.release()
    await hold()
    expect(browser.getUserMedia.mock.calls[1][0].audio.deviceId).toEqual({exact: 'usb'})
    expect(sent()).toEqual([START])
  })

  test('a microphone chosen while the first one opens is not replaced by the other', async () => {
    const request = browser.hold()
    await hold()
    await usePreferencesStore().chooseInput('laptop')
    request.grant()
    await settled()
    expect(sent()).toEqual([])
    expect(store.error).toBe('The microphone has changed: press again to transmit.')
  })

  test.each([
    ['nothing', []],
    ['the system default', ['', 'usb']],
  ])('hidden names do not matter when %s was chosen', async (_, history) => {
    const preferences = usePreferencesStore()
    preferences.inputHistory = history
    browser.devices = [{kind: 'audioinput', deviceId: 'default', label: 'Default'}]
    await preferences.refreshDevices()
    await hold()
    expect(sent()).toEqual([START])
    expect(browser.getUserMedia.mock.calls[0][0].audio.deviceId).toBeUndefined()
  })

  test('a chosen microphone that cannot be looked for does not transmit, and is told to be missing in the end', async () => {
    const preferences = usePreferencesStore()
    await preferences.chooseInput('usb')
    const named = browser.devices
    browser.devices = [{kind: 'audioinput', deviceId: '', label: ''}]
    await preferences.refreshDevices()
    const messages = []
    for (let i = 0; i < 3; i++) {
      await hold()
      messages.push(store.error)
      expectAtRest()
      store.release()
    }
    const missing = 'The chosen microphone was not found: check the microphone in the preferences.'
    expect(messages).toEqual(['The microphones could not be identified: press again to transmit.', missing, missing])
    expect(sent()).toEqual([])
    browser.devices = named
    await hold()
    expect(sent()).toEqual([START])
  })

  test('a chosen microphone known to be absent gives way to the next one', async () => {
    const preferences = usePreferencesStore()
    await preferences.chooseInput('laptop')
    await preferences.chooseInput('gone')
    await hold()
    expect(browser.getUserMedia.mock.calls[0][0].audio.deviceId).toEqual({exact: 'laptop'})
    expect(sent()).toEqual([START])
  })

  test('an interruption during the microphone request is told', async () => {
    const request = browser.hold()
    await hold()
    store.interrupted()
    expect(store.error).toBe('The connection to the station was interrupted: press again to transmit.')
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
  })

  test('a control channel that is not open sends nothing', async () => {
    Object.assign(agent.channel, {readyState: 'closing'})
    await hold()
    expect(sent()).toEqual([])
    expect(browser.getUserMedia).not.toHaveBeenCalled()
    expect(store.error).not.toBeNull()
    expectAtRest()
    store.tune()
    expectAtRest()
  })

  test('a connection that is interrupted stops the transmission and starts none', async () => {
    await latched()
    store.interrupted()
    expect(sent()).toEqual([START, STOP])
    expect(store.error).toBe('Transmission stopped: connection to the station lost')
    useAgentConnectionStore().peerConnection = {connectionState: 'disconnected'} as never
    await hold()
    expect(sent()).toEqual([START, STOP])
    expectAtRest()
  })

  describe('back after an interruption, before the agent said what it did', () => {
    const connection = (connectionState: string) => {
      useAgentConnectionStore().peerConnection = {connectionState} as never
    }

    /** On the air, then out of reach for a moment: the display still says that this client transmits. */
    async function interruptedOnTheAir() {
      await latched()
      connection('disconnected')
      store.interrupted()
      connection('connected')
      expect(orders()).toEqual([START, STOP])
      expect(store.stateUnknown).toBe(true)
    }

    async function shortPress() {
      await hold()
      store.release()
      await wait(1000)
    }

    test('a press only stops, however many times', async () => {
      await interruptedOnTheAir()
      await shortPress()
      await shortPress()
      expect(orders()).toEqual([START, STOP, STOP, STOP])
      expectAtRest()
    })

    test('a press only stops too when the interruption came right after the stop', async () => {
      await latched()
      store.stopNow()
      store.interrupted()
      await shortPress()
      expect(orders()).toEqual([START, STOP, STOP])
      expectAtRest()
    })

    test('once the agent has told the end, a press transmits', async () => {
      await interruptedOnTheAir()
      await says({state: RECEIVE, end: RigTransmitEnd.RELEASED})
      expect(store.stateUnknown).toBe(false)
      await shortPress()
      expect(orders()).toEqual([START, STOP, START])
    })

    test('still out of reach, a press sends nothing and says why', async () => {
      await interruptedOnTheAir()
      connection('disconnected')
      await shortPress()
      expect(orders()).toEqual([START, STOP])
      expect(store.error).toBe('The transmission could not start.')
    })

    test('a new connection knows its state', async () => {
      await interruptedOnTheAir()
      agent = fakeDataChannel()
      control.registerDataChannel(agent.channel)
      expect(store.stateUnknown).toBe(false)
    })

    test('an interruption at receive leaves nothing unknown', async () => {
      store.interrupted()
      await says({state: TRANSMIT, own: false})
      store.interrupted()
      expect(store.stateUnknown).toBe(false)
    })
  })
})

describe('without a user any more', () => {
  test('the transmission stops and the microphone closes, on a connection that stays', async () => {
    await latched()
    store.silence()
    expect(orders()).toEqual([START, STOP])
    expect(browser.tracks[0].readyState).toBe('ended')
    expectAtRest()
  })

  test('what waits for the microphone is given up', async () => {
    const request = browser.hold()
    await hold()
    store.silence()
    request.grant()
    await wait(1000)
    expect(sent()).toEqual([])
    expect(browser.tracks.every((track) => track.readyState === 'ended')).toBe(true)
  })

  test('the answers still to come are not forgotten', async () => {
    await hold()
    store.silence()
    await hold()
    expect(orders()).toEqual([START, STOP])
    expect(store.error).toMatch(/still ending/)
  })
})
