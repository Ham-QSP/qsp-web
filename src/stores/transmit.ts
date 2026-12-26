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
import {startKeepAlive} from '@/rig/keepAlive'
import {Microphone, microphoneFailure} from '@/rig/microphone'
import {PttGesture} from '@/rig/pttGesture'
import {endMessage, isRefusal, type TransmitStatus} from '@/rig/transmitControls'

/** The stop goes out this long after the gesture, so that the end of the last word is transmitted. */
export const VOICE_TAIL_MS = 150

export const MICROPHONE_READY = 'The microphone is ready: press again to transmit.'
const MICROPHONE_LOST = 'Transmission stopped: the microphone was disconnected'
const CANNOT_TRANSMIT = 'The transmission could not start.'
const CANNOT_GO_ON = 'Transmission stopped: the browser could not keep it up'
const CONNECTION_LOST = endMessage(RigTransmitEnd.KEEP_ALIVE_LOST)

/** A transmission this client asked for: START or TUNE was sent, STOP was not. */
interface Transmission {
  activity: 'transmit' | 'tune'
  /** The agent said that this client is on the air. */
  confirmed: boolean
  stopKeepAlive: () => void
  /** The stop to come, once the gesture asked for it. */
  tail: {timer: ReturnType<typeof setTimeout>, at: number} | null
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
  let transmission: Transmission | null = null
  /** The last press that is still opening the microphone; no longer wanted once released. */
  let request: {wanted: boolean} | null = null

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

  /** Nothing is asked any more: no gesture, no keep-alive, no voice, no stop to come. Sends nothing. */
  function rest() {
    gesture.ended()
    request = null
    microphone.setLive(false)
    if (!transmission) return
    const {stopKeepAlive, tail} = transmission
    transmission = null
    if (tail) clearTimeout(tail.timer)
    stopKeepAlive()
  }

  function stopNow() {
    if (transmission) send(RigTransmitAction.STOP)
    rest()
  }

  /** Stops at once for a reason the gesture does not know. */
  function fail(message: string | null) {
    stopNow()
    error.value = message
  }

  function keepAlive() {
    if (!transmission) return
    // The timer of the stop is slowed down in a page in the background, not this one
    if (transmission.tail && performance.now() >= transmission.tail.at) stopNow()
    else if (!send(RigTransmitAction.KEEP_ALIVE)) fail(CONNECTION_LOST)
  }

  function start(activity: Transmission['activity']) {
    let stopKeepAlive: () => void
    try {
      stopKeepAlive = startKeepAlive(keepAlive, () => fail(CANNOT_GO_ON))
    } catch (e) {
      console.warn('The keep-alive could not start', e)
      fail(CANNOT_TRANSMIT)
      return
    }
    transmission = {activity, confirmed: false, stopKeepAlive, tail: null}
    if (!send(activity === 'tune' ? RigTransmitAction.TUNE : RigTransmitAction.START)) {
      rest()
      error.value = CANNOT_TRANSMIT
      return
    }
    if (activity === 'transmit') microphone.setLive(true)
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

  /** The control channel is open on a connection that works: what is sent now is not kept for later. */
  function reachable(): boolean {
    const state = useAgentConnectionStore().peerConnection?.connectionState
    return control.dataChannel?.readyState === 'open' && state !== 'disconnected' && state !== 'failed'
  }

  function press() {
    if (transmission?.activity === 'tune') {
      stopNow()
      return
    }
    // Only to start: a press always stops what is on the air
    if (!transmission && !allowed()) return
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
    // The microphone is not even opened for an agent out of reach
    if (reachable()) void transmit()
    else fail(CANNOT_TRANSMIT)
  }

  /** Transmits once the microphone is ready, unless the gesture gave up or the browser had to ask meanwhile. */
  async function transmit() {
    const mine = {wanted: true}
    request = mine
    // Left for another press, or by a disconnection
    const left = () => request !== mine
    try {
      const named = preferences.labelsAvailable
      let {track, prompted} = await microphone.open(preferences.microphoneConstraints(), preferences.micGainDb)
      if (left()) return
      if (!named) {
        // The microphones are known only now: the chosen one may not be the one just opened
        await preferences.refreshDevices()
        if (left()) return
        const chosen = await microphone.open(preferences.microphoneConstraints(), preferences.micGainDb)
        if (left()) return
        track = chosen.track
        prompted ||= chosen.prompted
      }
      const sender = useAgentConnectionStore().audioSender
      if (!sender) throw new Error('No connection to send the voice on')
      if (sender.track !== track) await sender.replaceTrack(track)
      if (left()) return
      if (!microphone.ready) throw new Error('The microphone went away')
      if (!mine.wanted || prompted) {
        rest()
        error.value = MICROPHONE_READY
      } else if (!reachable()) {
        fail(CANNOT_TRANSMIT)
      } else {
        request = null
        start('transmit')
      }
    } catch (e) {
      if (left()) return
      console.warn('The microphone could not be used to transmit', e)
      fail(microphoneFailure(e))
    }
  }

  function release() {
    const asked = gesture.release(performance.now())
    // Released while the microphone is opening: even a short press never transmits
    if (asked === 'stop' || request) stopSoon()
  }

  function cancel() {
    if (gesture.cancel() === 'stop') stopSoon()
  }

  /** Starts a tuning of the antenna tuner. It takes no microphone, and ends by itself. */
  function tune() {
    if (transmission || request?.wanted || !allowed()) return
    error.value = null
    if (reachable()) start('tune')
    else error.value = CANNOT_TRANSMIT
  }

  /** To call before the connection is closed: stops the transmission, then closes the microphone. */
  function disconnect() {
    stopNow()
    microphone.close()
  }

  /** The agent is out of reach, maybe for a moment only: it has cut the transmission, or is about to. */
  function interrupted() {
    if (transmission) fail(CONNECTION_LOST)
    else stopNow()
  }

  microphone.onlost = () => {
    // A tuning does not use it, and nobody is speaking at receive
    if (transmission?.activity === 'transmit') fail(MICROPHONE_LOST)
    else if (request) fail(microphoneFailure(null))
  }

  function agentSaid(status: TransmitStatus, before: TransmitStatus) {
    const ownOnAir = status.own && status.activity !== 'receive'
    // Sent to the client that asked only, so always about a request of this one
    if (status.end !== null && isRefusal(status.end)) {
      rest()
      error.value = endMessage(status.end)
      if (ownOnAir) send(RigTransmitAction.STOP)
      return
    }
    if (!transmission) {
      // On the air while nothing is asked, for example after a late answer
      if (ownOnAir) send(RigTransmitAction.STOP)
      return
    }
    if (ownOnAir) {
      if (status.activity === transmission.activity) transmission.confirmed = true
      else if (transmission.confirmed) stopNow()
      return
    }
    if (transmission.confirmed || answersRequest(status, before)) {
      rest()
      error.value = status.end === null ? null : endMessage(status.end)
    }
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
    rest()
    microphone.close()
  }, {flush: 'sync'})
  watch(() => preferences.micGainDb, (db) => microphone.setGain(db), {flush: 'sync'})

  window.addEventListener('pagehide', stopNow)
  onScopeDispose(() => {
    window.removeEventListener('pagehide', stopNow)
    disconnect()
  })

  return {error, press, release, cancel, stopNow, tune, disconnect, interrupted}
})
