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
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {agentSettingsPage, connectionSteps, isConnecting, rigOverlay, stepColor, type SubsystemView, type RigConnection} from '../src/rig/rigOverlay.ts'

function connection(state: string, progress: Partial<RigConnection> = {}): RigConnection {
  return {
    state,
    agentName: 'Shack',
    signaled: false,
    sessionEstablished: false,
    audioFlowing: false,
    transceiverReady: false,
    transceiverTimedOut: false,
    agentsOnline: 1,
    transceiverStatus: null,
    audioStatus: null,
    audioErrorDismissed: false,
    ...progress,
  }
}

const statuses = (c: RigConnection) => connectionSteps(c).map((step) => `${step.key}:${step.status}`)

test('the steps are the signaling, the session, the audio and the transceiver', () => {
  assert.deepEqual(connectionSteps(connection('INIT')).map((step) => step.key), ['signaling', 'session', 'audio', 'transceiver'])
})

test('at the start, only the signaling is under way', () => {
  assert.deepEqual(statuses(connection('INIT')), ['signaling:active', 'session:pending', 'audio:pending', 'transceiver:pending'])
  assert.deepEqual(statuses(connection('SIGNALING')), ['signaling:active', 'session:pending', 'audio:pending', 'transceiver:pending'])
})

test('once the agent answered, the session is under way', () => {
  assert.deepEqual(
    statuses(connection('SESSION_EXCHANGE', {signaled: true})),
    ['signaling:done', 'session:active', 'audio:pending', 'transceiver:pending'],
  )
})

test('once the session is established, the audio and the transceiver go on in parallel', () => {
  const established = {signaled: true, sessionEstablished: true}
  assert.deepEqual(
    statuses(connection('CONNECTED', established)),
    ['signaling:done', 'session:done', 'audio:active', 'transceiver:active'],
  )
  assert.deepEqual(
    statuses(connection('CONNECTED', {...established, transceiverReady: true})),
    ['signaling:done', 'session:done', 'audio:active', 'transceiver:done'],
  )
})

test('the rig is veiled until every step is done', () => {
  const established = {signaled: true, sessionEstablished: true}
  assert.equal(rigOverlay(connection('CONNECTED', {...established, audioFlowing: true}))?.title, 'Connecting to Shack…')
  assert.equal(rigOverlay(connection('CONNECTED', {...established, audioFlowing: true, transceiverReady: true})), null)
})

test('a failed connection shows the steps under way as failed', () => {
  const overlay = rigOverlay(connection('FAILED', {signaled: true}))
  assert.equal(overlay?.title, 'The connection to the agent failed')
  assert.deepEqual(
    overlay?.steps.map((step) => step.status),
    ['done', 'failed', 'pending', 'pending'],
  )
})

test('a connection lost once complete shows no steps', () => {
  const complete = {signaled: true, sessionEstablished: true, audioFlowing: true, transceiverReady: true}
  const overlay = rigOverlay(connection('FAILED', complete))
  assert.equal(overlay?.title, 'The connection to the agent failed')
  assert.deepEqual(overlay?.steps, [])
})

test('without an agent, the rig is veiled with a message that tells how to connect one, without steps', () => {
  const overlay = rigOverlay(connection('NOT_CONNECTED', {agentName: null}))
  assert.equal(overlay?.title, 'No agent connected')
  assert.equal(overlay?.action, 'choose-agent')
  assert.deepEqual(overlay?.steps, [])
  assert.equal(rigOverlay(connection('DISCONNECTING'))?.title, 'No agent connected')
})

test('while connecting, the name of the agent is shown when known', () => {
  assert.equal(rigOverlay(connection('INIT'))?.title, 'Connecting to Shack…')
  assert.equal(rigOverlay(connection('INIT', {agentName: null}))?.title, 'Connecting…')
})

test('a transceiver that does not answer in time fails its step and says why', () => {
  const late = {signaled: true, sessionEstablished: true, audioFlowing: true, transceiverTimedOut: true}
  const overlay = rigOverlay(connection('CONNECTED', late))
  assert.equal(overlay?.title, 'The transceiver does not answer')
  assert.match(overlay?.text ?? '', /rig is on/)
  assert.deepEqual(overlay?.steps.map((step) => step.status), ['done', 'done', 'done', 'failed'])
})

test('a transceiver that answers after the timeout is done, and the rig is no longer veiled', () => {
  const late = {signaled: true, sessionEstablished: true, audioFlowing: true, transceiverTimedOut: true}
  assert.equal(rigOverlay(connection('CONNECTED', {...late, transceiverReady: true})), null)
})

test('without an agent online, the overlay offers to set one up instead of the list', () => {
  for (const state of ['NOT_CONNECTED', 'FAILED']) {
    const overlay = rigOverlay(connection(state, {agentsOnline: 0}))
    assert.equal(overlay?.action, 'set-up-agent')
    assert.match(overlay?.text ?? '', /None of your agents is online/)
  }
  assert.equal(rigOverlay(connection('FAILED', {signaled: true}))?.action, 'choose-agent')
})

test('nothing is offered while a connection is under way', () => {
  assert.equal(rigOverlay(connection('INIT'))?.action, null)
  const late = {signaled: true, sessionEstablished: true, audioFlowing: true, transceiverTimedOut: true}
  assert.equal(rigOverlay(connection('CONNECTED', late))?.action, null)
})

test('the agent settings are those of the station when the user has a single one', () => {
  assert.equal(agentSettingsPage(['s1']), '/settings/station/s1/agents')
  assert.equal(agentSettingsPage([]), '/settings/station')
  assert.equal(agentSettingsPage(['s1', 's2']), '/settings/station')
})

const established = {signaled: true, sessionEstablished: true}
const initializing = (step: SubsystemView['step']): SubsystemView => ({state: 'initialization', step, errorMessage: ''})
const failedResource = (errorMessage: string): SubsystemView => ({state: 'error', step: null, errorMessage})
const audioError = failedResource('Audio device "USB Audio CODEC" not found.')

test('the steps follow the agent statuses', () => {
  const c = connection('CONNECTED', {
    ...established,
    transceiverStatus: initializing('transceiver-connecting'),
    audioStatus: initializing('audio-waiting-for-transceiver'),
  })
  assert.deepEqual(statuses(c), ['signaling:done', 'session:done', 'audio:active', 'transceiver:active'])
  const text = rigOverlay(c)?.text ?? ''
  assert.match(text, /Connecting to the transceiver \(and powering it on\)…/)
  assert.match(text, /Audio: waiting for the transceiver…/)
})

test('a transceiver error shows only its step as failed', () => {
  const overlay = rigOverlay(connection('FAILED', {
    ...established,
    transceiverStatus: failedResource('Rig not responding'),
    audioStatus: initializing('audio-opening'),
  }))
  assert.deepEqual(overlay?.steps.map((step) => `${step.key}:${step.status}`), [
    'signaling:done', 'session:done', 'audio:pending', 'transceiver:failed',
  ])
  assert.equal(overlay?.title, 'The transceiver could not be opened')
  assert.equal(overlay?.text, 'Rig not responding')
  assert.equal(overlay?.action, 'choose-agent')
})

test('a transceiver error leaves the audio step pending even when the audio failed too', () => {
  const c = connection('FAILED', {
    ...established,
    transceiverStatus: failedResource('Rig not responding'),
    audioStatus: audioError,
  })
  assert.deepEqual(statuses(c), ['signaling:done', 'session:done', 'audio:pending', 'transceiver:failed'])
})

test('an audio error keeps the overlay with a choice', () => {
  const c = connection('CONNECTED', {...established, transceiverReady: true, audioStatus: audioError})
  assert.deepEqual(statuses(c), ['signaling:done', 'session:done', 'audio:failed', 'transceiver:done'])
  const overlay = rigOverlay(c)
  assert.equal(overlay?.title, 'The audio of the rig could not be opened')
  assert.equal(overlay?.text, 'Audio device "USB Audio CODEC" not found.\nYou can still control the rig, without sound.')
  assert.equal(overlay?.action, 'audio-error')
  assert.equal(overlay?.canContinue, true)
})

test('continue is not offered before the transceiver is ready', () => {
  const overlay = rigOverlay(connection('CONNECTED', {...established, audioStatus: audioError}))
  assert.equal(overlay?.action, 'audio-error')
  assert.equal(overlay?.canContinue, false)
})

test('a dismissed audio error lets the rig show', () => {
  const dismissed = {...established, audioStatus: audioError, audioErrorDismissed: true}
  assert.equal(rigOverlay(connection('CONNECTED', {...dismissed, transceiverReady: true})), null)
  assert.notEqual(rigOverlay(connection('CONNECTED', dismissed)), null)
})

test('a dismissed audio error stays dismissed while the agent tries the audio again', () => {
  const retry = {...established, audioErrorDismissed: true, transceiverReady: true}
  for (const audioStatus of [initializing('audio-opening'), {state: 'pending', step: null, errorMessage: ''} as SubsystemView]) {
    assert.equal(rigOverlay(connection('CONNECTED', {...retry, audioStatus})), null)
  }
})

test('the order of the transceiver status and of the capabilities does not matter', () => {
  const ready: SubsystemView = {state: 'ready', step: null, errorMessage: ''}
  const capabilitiesFirst = connection('CONNECTED', {...established, transceiverReady: true, audioFlowing: true, transceiverStatus: initializing('transceiver-connecting')})
  assert.equal(rigOverlay(capabilitiesFirst), null)
  const statusFirst = connection('CONNECTED', {...established, audioFlowing: true, transceiverStatus: ready})
  assert.equal(statusFirst.transceiverReady, false)
  assert.equal(statuses(statusFirst)[3], 'transceiver:active')
})

test('no overlay, or one without steps, is no connection under way', () => {
  assert.equal(isConnecting(null, false), false)
  assert.equal(isConnecting(rigOverlay(connection('NOT_CONNECTED')), false), false)
})

test('a connection with no failed step is under way', () => {
  assert.equal(isConnecting(rigOverlay(connection('INIT')), false), true)
  assert.equal(isConnecting(rigOverlay(connection('CONNECTED', established)), false), true)
})

test('a failed step stops the connection under way', () => {
  assert.equal(isConnecting(rigOverlay(connection('FAILED', {signaled: true})), false), false)
  assert.equal(isConnecting(rigOverlay(connection('CONNECTED', {...established, transceiverTimedOut: true})), true), false)
})

test('the failed audio step does not count once its error is dismissed', () => {
  const audioFailed = rigOverlay(connection('CONNECTED', {...established, audioStatus: audioError}))
  assert.equal(isConnecting(audioFailed, false), false)
  assert.equal(isConnecting(audioFailed, true), true)
})

test('a step is colored by its status, none while pending', () => {
  assert.equal(stepColor('done'), 'success')
  assert.equal(stepColor('active'), 'primary')
  assert.equal(stepColor('failed'), 'error')
  assert.equal(stepColor('pending'), undefined)
})
