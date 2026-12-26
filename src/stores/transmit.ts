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

import {onScopeDispose, ref, watch} from 'vue'
import {defineStore} from 'pinia'
import {RigTransmitAction, RigTransmitEnd} from '@ham-qsp/proto-files'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore} from '@/stores/agentControl'
import {usePreferencesStore} from '@/stores/preferences'
import {DEFAULT_DEVICE_ID} from '@/preferences/audioDeviceChoice'
import {type KeepAliveClock, startKeepAlive} from '@/rig/keepAlive'
import {Microphone, microphoneFailure} from '@/rig/microphone'
import {PttGesture} from '@/rig/pttGesture'
import {endMessage, isRefusal, type TransmitStatus} from '@/rig/transmitControls'

/** The stop goes out this long after the gesture, so that the end of the last word is transmitted. */
export const VOICE_TAIL_MS = 150

/** How long the agent has to say that this client is on the air, or that a transmission never confirmed has ended. */
export const CONFIRMATION_LIMIT_MS = 3000

export const MICROPHONE_READY = 'The microphone is ready: press again to transmit.'
const MICROPHONE_UNKNOWN = 'The microphones could not be identified: press again to transmit.'
const MICROPHONE_NOT_FOUND = 'The chosen microphone was not found: check the microphone in the preferences.'
const MICROPHONE_CHANGED = 'The microphone has changed: press again to transmit.'
const MICROPHONE_LOST = 'Transmission stopped: the microphone was disconnected'
const CANNOT_TRANSMIT = 'The transmission could not start.'
const CANNOT_GO_ON = 'Transmission stopped: the browser could not keep it up'
const NOT_ANSWERED = 'Transmission stopped: the station did not answer'
const ENDED_BY_STATION = 'Transmission stopped by the station'
const STILL_ENDING = 'The station is still ending the previous transmission: press again.'
const INTERRUPTED = 'The connection to the station was interrupted: press again to transmit.'
const CONNECTION_LOST = endMessage(RigTransmitEnd.KEEP_ALIVE_LOST)

type Activity = 'transmit' | 'tune'

/** A transmission this client asked for: START or TUNE was sent, STOP was not. */
interface Transmission {
  activity: Activity
  askedAt: number
  /** The agent said that this client is on the air. */
  confirmed: boolean
  /** Until when its confirmation may be the one of an older transmission, and its end too; 0 when it is its own. */
  doubtfulUntil: number
  /** The stop to come, once the gesture asked for it. */
  tail: {timer: ReturnType<typeof setTimeout>, at: number} | null
}

/** A transmission whose STOP was sent, and whose end the agent has not told yet. */
interface Stopped {
  /**
   * Nothing new is sent, because the late answers of this one would be taken for those of the new one. False when it
   * was confirmed: only its end is to come, which is told from the answer to a new request.
   */
  blocks: boolean
  /** From then on its end is no longer expected: it may never come. */
  until: number
  activity: Activity
  /** Stopped because of an answer that may have been the one of another: it casts no doubt once its time has passed. */
  dropped: boolean
}

/**
 * Puts the transceiver on the air with the voice of the user, and takes it back. The gesture asks, the agent decides:
 * what is on the air is told by `transmitStatus` of the agentControl store, never here.
 */
export const useTransmitStore = defineStore('transmit', () => {
  const control = useAgentControlStore()
  const preferences = usePreferencesStore()

  /** What to tell the user about the last request; null when there is nothing to tell. */
  const error = ref<string | null>(null)

  const gesture = new PttGesture()
  const microphone = new Microphone()
  /** One for the whole connection, started by the first request. */
  let clock: KeepAliveClock | null = null
  let transmission: Transmission | null = null
  /** What was asked and is not sent yet; a press is no longer wanted once released. Never with a transmission. */
  let request: {activity: Activity, wanted: boolean} | null = null
  /** From the oldest: the agent tells their ends in this order. */
  let stopped: Stopped[] = []
  /** Never answered in time: the next confirmation may be the late one of these. Cleared by the next answer. */
  let late: Activity[] = []
  /**
   * An end was never told in this connection, so an answer may always be the one of an older request. Whatever is
   * dropped is then stopped too: one STOP too many is harmless, a missing one is not.
   */
  let unsure = false
  /**
   * After an interruption of the connection, the last state the agent told may be over: true until it speaks again. A
   * press on a badge that still shows this client on the air is then meant to stop it, never to start.
   */
  const stateUnknown = ref(false)
  /** The chosen microphone that the last press could not look for: the next one says so. */
  let notFound: string | null = null

  /** The stopped transmissions whose end is still expected. */
  function awaited(): Stopped[] {
    const now = performance.now()
    const expired = stopped.filter(({until}) => now >= until)
    if (expired.length > 0) {
      unsure = true
      late.push(...expired.filter(({blocks, dropped}) => blocks && !dropped).map(({activity}) => activity))
      stopped = stopped.filter(({until}) => now < until)
    }
    return stopped
  }

  /** Whether the message went out. */
  function send(action: RigTransmitAction): boolean {
    if (control.dataChannel?.readyState !== 'open') return false
    try {
      control.sendTransmit(action)
      return true
    } catch (e) {
      console.warn('A transmit command could not be sent', e)
      return false
    }
  }

  /** Nothing is asked any more, and the voice is cut. Gives the transmission that was going on, if any. */
  function forget(): Transmission | null {
    gesture.ended()
    request = null
    microphone.setLive(false)
    const going = transmission
    transmission = null
    if (going?.tail) clearTimeout(going.tail.timer)
    return going
  }

  /** The agent said that this transmission ended. It is stopped all the same when that may be about an older one. */
  function over() {
    if (forget() && unsure) send(RigTransmitAction.STOP)
    late = []
  }

  /** The agent told an end that may be the one of an older transmission: the answers to this one may be to come. */
  function drop() {
    halt(true)
    late = []
  }

  function halt(dropped: boolean) {
    const going = forget()
    if (!going) return
    send(RigTransmitAction.STOP)
    const now = performance.now()
    const answered = going.confirmed && now >= going.doubtfulUntil
    stopped.push({blocks: !answered, until: now + CONFIRMATION_LIMIT_MS, activity: going.activity, dropped})
  }

  function stopNow() {
    halt(false)
  }

  /** Stops at once for a reason the gesture does not know. */
  function fail(message: string | null) {
    stopNow()
    error.value = message
  }

  /** On each tick of the worker, which goes on in a page in the background, unlike the timers of the page. */
  function tick() {
    if (!transmission) return
    const now = performance.now()
    if (transmission.tail && now >= transmission.tail.at) stopNow()
    else if (!transmission.confirmed && now >= transmission.askedAt + CONFIRMATION_LIMIT_MS) fail(NOT_ANSWERED)
    else if (!send(RigTransmitAction.KEEP_ALIVE)) fail(CONNECTION_LOST)
  }

  /** Settles once the keep-alive runs: without it, nothing is to be sent. */
  function keepAliveReady(): Promise<void> {
    if (!clock || clock.stopped) {
      clock = startKeepAlive(tick, () => {
        if (transmission) fail(CANNOT_GO_ON)
      })
    }
    return clock.ready
  }

  /** Why nothing can be sent now; null when it can. */
  function obstacle(): string | null {
    const state = useAgentConnectionStore().peerConnection?.connectionState
    // On a connection that does not work, a message would be kept and go out later
    if (control.dataChannel?.readyState !== 'open' || state === 'disconnected' || state === 'failed') return CANNOT_TRANSMIT
    if (!allowed()) return endMessage(RigTransmitEnd.REFUSED_NOT_ALLOWED)
    if (awaited().some(({blocks}) => blocks)) return STILL_ENDING
    return null
  }

  /** Sends START or TUNE. The keep-alive runs, and the microphone is ready for a START. */
  function start(activity: Activity) {
    const reason = obstacle()
    if (reason !== null) {
      fail(reason)
      return
    }
    request = null
    transmission = {activity, askedAt: performance.now(), confirmed: false, doubtfulUntil: 0, tail: null}
    if (!send(activity === 'tune' ? RigTransmitAction.TUNE : RigTransmitAction.START)) fail(CANNOT_TRANSMIT)
    else if (activity === 'transmit') microphone.setLive(true)
  }

  /** The gesture asks to stop: at the end of the word when on the air, at once when nothing was sent yet. */
  function stopSoon() {
    if (request) {
      // The microphone goes on opening, for the next press
      request.wanted = false
      gesture.ended()
    } else if (transmission && !transmission.tail) {
      transmission.tail = {timer: setTimeout(stopNow, VOICE_TAIL_MS), at: performance.now() + VOICE_TAIL_MS}
    }
  }

  function allowed(): boolean {
    return control.transceiverCapabilities?.transmit?.allowed === true
  }

  function press() {
    if ((transmission ?? request)?.activity === 'tune') {
      stopNow()
      return
    }
    // Only to start: a press always stops what is on the air
    if (!transmission && !allowed()) return
    if (stateUnknown.value && !transmission && !request && obstacle() === null) {
      send(RigTransmitAction.STOP)
      return
    }
    if (gesture.press(performance.now()) === 'stop') {
      stopSoon()
      return
    }
    error.value = null
    if (transmission) {
      // Pressed again before the stop went out: the same transmission goes on
      if (transmission.tail) clearTimeout(transmission.tail.timer)
      transmission.tail = null
      return
    }
    // The microphone is not even opened when nothing could be sent
    const reason = obstacle()
    if (reason === null) void transmit()
    else fail(reason)
  }

  /** Whether the browser tells the microphones, which it may hide until one is opened. */
  function microphonesKnown(): boolean {
    return preferences.presentInputs.some(({label}) => label !== '')
  }

  /**
   * The microphone the user chose, when it is not seen while the browser hides them: it may be there, so another one
   * is not to be used in its place. Null without a choice, or when the choice is present or known to be absent.
   */
  function unidentifiedChoice(): string | null {
    const [chosen] = preferences.inputHistory
    if (chosen === undefined || chosen === DEFAULT_DEVICE_ID || microphonesKnown()) return null
    return preferences.presentInputs.some(({deviceId}) => deviceId === chosen) ? null : chosen
  }

  /** Transmits once the microphone is ready, unless the gesture gave up or the browser had to ask meanwhile. */
  async function transmit() {
    const mine = {activity: 'transmit' as const, wanted: true}
    request = mine
    // Left for another request, or by a disconnection
    const left = () => request !== mine
    const running = keepAliveReady()
    let prompted: boolean
    try {
      const opened = await microphone.open(preferences.microphoneConstraints(), preferences.micGainDb)
      let track = opened.track
      prompted = opened.prompted
      if (left()) return
      if (unidentifiedChoice() !== null) {
        // The browser may tell the microphones now that one is open
        await preferences.refreshDevices()
        if (left()) return
        const chosen = await microphone.open(preferences.microphoneConstraints(), preferences.micGainDb)
        if (left()) return
        track = chosen.track
        prompted ||= chosen.prompted
      } else if (!microphonesKnown()) {
        // For the preferences only: without a choice to look for, the microphone stays the same
        void preferences.refreshDevices()
      }
      const sender = useAgentConnectionStore().audioSender
      if (!sender) throw new Error('No connection to send the voice on')
      if (sender.track !== track) await sender.replaceTrack(track)
      if (left()) return
    } catch (e) {
      if (left()) return
      console.warn('The microphone could not be used to transmit', e)
      fail(microphoneFailure(e))
      return
    }
    try {
      await running
    } catch {
      if (!left()) fail(CANNOT_TRANSMIT)
      return
    }
    if (left()) return
    // From here to the START nothing waits: what is checked is what is used
    const unidentified = unidentifiedChoice()
    const again = unidentified !== null && unidentified === notFound
    notFound = unidentified
    if (!microphone.ready) fail(microphoneFailure(null))
    else if (unidentified !== null) fail(again ? MICROPHONE_NOT_FOUND : MICROPHONE_UNKNOWN)
    else if (!microphone.isOpenedWith(preferences.microphoneConstraints())) fail(MICROPHONE_CHANGED)
    else if (!mine.wanted || prompted) fail(MICROPHONE_READY)
    else start('transmit')
  }

  function release() {
    const asked = gesture.release(performance.now())
    // Released while the microphone is opening: even a short press never transmits
    if (asked === 'stop' || request?.activity === 'transmit') stopSoon()
  }

  /**
   * A press that can only stop, for a gesture that must not start anything: stops what is under way, confirmed or not.
   * Whether there was something to stop.
   */
  function stop(): boolean {
    if (!transmission && !request?.wanted) return false
    if ((transmission ?? request)?.activity === 'tune') stopNow()
    else {
      gesture.ended()
      stopSoon()
    }
    return true
  }

  function cancel() {
    if (gesture.cancel() === 'stop') stopSoon()
  }

  /** Starts a tuning of the antenna tuner. It takes no microphone, and ends by itself. */
  function tune() {
    if (transmission || request?.wanted || !allowed()) return
    error.value = null
    const reason = obstacle()
    if (reason === null) void startTuning()
    else fail(reason)
  }

  async function startTuning() {
    // Takes the place of a press that was released: what its microphone becomes no longer matters
    const mine = {activity: 'tune' as const, wanted: true}
    request = mine
    try {
      await keepAliveReady()
    } catch {
      if (request === mine) fail(CANNOT_TRANSMIT)
      return
    }
    if (request === mine) start('tune')
  }

  /** Closes what serves one connection only. */
  function closeDevices() {
    microphone.close()
    clock?.stop()
    clock = null
    stopped = []
    late = []
    unsure = false
    notFound = null
  }

  /** To call before the connection is closed: stops the transmission, then closes the microphone. */
  function disconnect() {
    stopNow()
    closeDevices()
  }

  /**
   * Nobody is signed in any more: stops the transmission and closes the microphone. The connection stays, so the
   * answers of the agent that are still to come are not forgotten.
   */
  function silence() {
    stopNow()
    microphone.close()
  }

  /** The agent is out of reach, maybe for a moment only: it has cut the transmission, or is about to. */
  function interrupted() {
    const {activity, own} = control.transmitStatus
    // Also when it was stopped just before: the agent may not have told its end
    if (transmission || (own && activity !== 'receive')) stateUnknown.value = true
    if (transmission) fail(CONNECTION_LOST)
    else if (request) fail(INTERRUPTED)
  }

  microphone.onlost = () => {
    // A tuning does not use it, and nobody is speaking at receive
    if (transmission?.activity === 'transmit') fail(MICROPHONE_LOST)
    else if (request?.activity === 'transmit') fail(microphoneFailure(null))
  }

  function agentSaid(status: TransmitStatus, before: TransmitStatus) {
    stateUnknown.value = false
    const ownOnAir = status.own && status.activity !== 'receive'
    // Sent to the client that asked only, so always about a request of this one
    if (status.end !== null && isRefusal(status.end)) {
      refused()
      error.value = endMessage(status.end)
      if (ownOnAir) send(RigTransmitAction.STOP)
      return
    }
    if (ownOnAir) {
      if (!transmission) {
        // On the air while nothing is asked, for example after a late answer
        send(RigTransmitAction.STOP)
      } else if (status.activity !== transmission.activity) {
        if (transmission.confirmed) stopNow()
      } else if (!transmission.confirmed) {
        transmission.confirmed = true
        // Only one is on the air at a time. An end still expected was skipped, or this is about the older one
        const older = awaited()
        transmission.doubtfulUntil = Math.max(0, ...older.map(({until}) => until))
        // A late confirmation is the one of a request of the same kind
        if (late.includes(status.activity)) transmission.doubtfulUntil = performance.now() + CONFIRMATION_LIMIT_MS
        if (older.length > 0) unsure = true
        stopped = []
        late = []
      }
      return
    }
    const answers = answersRequest(status, before)
    const wasOwn = before.own && before.activity !== 'receive'
    // The ends come in order: the oldest stopped transmission is the first to end
    const older = wasOwn || answers ? awaited().shift() : undefined
    if (!transmission || !(transmission.confirmed || answers)) return
    // The agent cut the older one, confirmed, while its stop was on the way: the new one is still to be answered, and
    // is stopped after the limit if it never is
    if (wasOwn && older && !older.blocks && !transmission.confirmed) return
    // This client did not ask for this end; a tuning, however, ends by itself
    const silent = transmission.activity === 'tune' ? null : ENDED_BY_STATION
    // Maybe the end of an older one: this one may still go on the air, so it is stopped too
    if (performance.now() < transmission.doubtfulUntil || older) drop()
    else over()
    error.value = (status.end === null ? null : endMessage(status.end)) ?? silent
  }

  /** A refusal answers the oldest request that was not confirmed. */
  function refused() {
    const older = awaited().findIndex(({blocks}) => blocks)
    if (older < 0) {
      over()
      return
    }
    stopped.splice(older, 1)
    drop()
  }

  /**
   * Whether a state other than this client on the air is the answer to a request not confirmed yet. It may also be the
   * late end of the previous transmission, or the one of another client: those do not move the gesture.
   */
  function answersRequest(status: TransmitStatus, before: TransmitStatus): boolean {
    if (status.activity !== 'receive' || status.end === null) return false
    if (before.activity === 'receive') return true
    return before.own && status.end !== RigTransmitEnd.RELEASED
  }

  // Each message counts, even when two come together: no batching
  watch(() => control.transmitStatus, agentSaid, {flush: 'sync'})
  // Closed or replaced: what was asked on the previous channel is over
  watch(() => control.dataChannel, () => {
    forget()
    closeDevices()
    stateUnknown.value = false
  }, {flush: 'sync'})
  watch(() => preferences.micGainDb, (db) => microphone.setGain(db), {flush: 'sync'})

  window.addEventListener('pagehide', stopNow)
  onScopeDispose(() => {
    window.removeEventListener('pagehide', stopNow)
    disconnect()
  })

  return {error, stateUnknown, press, release, stop, cancel, stopNow, tune, silence, disconnect, interrupted}
})
