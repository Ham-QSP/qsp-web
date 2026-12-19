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
import {AgentSubsystem, SubsystemState, SubsystemStep} from '@ham-qsp/proto-files'
import {
  AGENT_SUBSYSTEM,
  type AgentSubsystems,
  applyAgentMessage,
  applySubsystemStatus,
  audioUnavailableLabel,
  mergeSubsystemStatuses,
  nextAudioErrorMessage,
  noSubsystems,
  removeAllChildren,
  SUBSYSTEM_STATE_BY_NUMBER,
  SUBSYSTEM_STEP_BY_NUMBER,
  type SubsystemStatusMessage,
  subsystemView,
  transceiverFailed,
  transceiverSilent,
} from '../src/rig/subsystemStatus.ts'
import type {SubsystemView} from '../src/rig/rigOverlay.ts'

const transceiver = (state: number, step = 0, errorMessage = ''): SubsystemStatusMessage =>
  ({subsystem: AgentSubsystem.TRANSCEIVER, state, step, errorMessage})
const audio = (state: number, step = 0, errorMessage = ''): SubsystemStatusMessage =>
  ({subsystem: AgentSubsystem.AUDIO, state, step, errorMessage})
const pending: SubsystemView = {state: 'pending', step: null, errorMessage: ''}
const ready: SubsystemView = {state: 'ready', step: null, errorMessage: ''}
const audioError = (errorMessage: string): SubsystemView => ({state: 'error', step: null, errorMessage})

test('the numbers are those of the enums of the proto package', () => {
  assert.deepEqual(AGENT_SUBSYSTEM, {TRANSCEIVER: AgentSubsystem.TRANSCEIVER, AUDIO: AgentSubsystem.AUDIO})
  assert.deepEqual(SUBSYSTEM_STATE_BY_NUMBER, {
    [SubsystemState.PENDING]: 'pending',
    [SubsystemState.INITIALIZATION]: 'initialization',
    [SubsystemState.READY]: 'ready',
    [SubsystemState.ERROR]: 'error',
  })
  assert.deepEqual(SUBSYSTEM_STEP_BY_NUMBER, {
    [SubsystemStep.TRANSCEIVER_CONNECTING]: 'transceiver-connecting',
    [SubsystemStep.TRANSCEIVER_POWERING_ON]: 'transceiver-powering-on',
    [SubsystemStep.AUDIO_OPENING]: 'audio-opening',
    [SubsystemStep.AUDIO_WAITING_FOR_TRANSCEIVER]: 'audio-waiting-for-transceiver',
  })
})

test('nothing is said at the start of a connection', () => {
  assert.deepEqual(noSubsystems(), {statuses: null, audioErrorMessage: null})
  assert.notEqual(noSubsystems(), noSubsystems())
})

test('a subsystem reads in plain types', () => {
  assert.deepEqual(
    subsystemView(transceiver(SubsystemState.INITIALIZATION, SubsystemStep.TRANSCEIVER_POWERING_ON)),
    {state: 'initialization', step: 'transceiver-powering-on', errorMessage: ''},
  )
  assert.deepEqual(subsystemView(audio(SubsystemState.ERROR, 0, 'No device')), audioError('No device'))
  assert.deepEqual(subsystemView(audio(SubsystemState.READY)), ready)
})

test('an unspecified or unknown state reads as pending, an unspecified or unknown step as none', () => {
  assert.deepEqual(subsystemView(audio(SubsystemState.UNSPECIFIED, SubsystemStep.UNSPECIFIED)), pending)
  assert.deepEqual(subsystemView(audio(42, 42)), pending)
})

test('the first status leaves pending the subsystems it does not mention', () => {
  assert.deepEqual(
    mergeSubsystemStatuses([transceiver(SubsystemState.INITIALIZATION, SubsystemStep.TRANSCEIVER_CONNECTING)], null),
    {transceiver: {state: 'initialization', step: 'transceiver-connecting', errorMessage: ''}, audio: pending},
  )
  assert.deepEqual(mergeSubsystemStatuses([], null), {transceiver: pending, audio: pending})
})

test('a partial status keeps what the agent said before of the other subsystem', () => {
  const previous = mergeSubsystemStatuses([transceiver(SubsystemState.READY), audio(SubsystemState.INITIALIZATION, SubsystemStep.AUDIO_OPENING)], null)
  const next = mergeSubsystemStatuses([audio(SubsystemState.READY)], previous)
  assert.deepEqual(next, {transceiver: ready, audio: ready})
  // The previous statuses are not changed
  assert.deepEqual(previous.audio, {state: 'initialization', step: 'audio-opening', errorMessage: ''})
  assert.notEqual(next, previous)
})

test('an unknown subsystem is ignored, the last report of a subsystem wins', () => {
  const unknown: SubsystemStatusMessage = {subsystem: 0, state: SubsystemState.ERROR, step: 0, errorMessage: 'Unknown'}
  assert.deepEqual(mergeSubsystemStatuses([unknown], null), {transceiver: pending, audio: pending})
  assert.deepEqual(
    mergeSubsystemStatuses([audio(SubsystemState.ERROR, 0, 'First'), audio(SubsystemState.READY)], null).audio,
    ready,
  )
})

test('the audio error is kept on an error, cleared once ready, untouched otherwise', () => {
  assert.equal(nextAudioErrorMessage(audioError('No device'), null), 'No device')
  assert.equal(nextAudioErrorMessage(audioError('Second'), 'First'), 'Second')
  assert.equal(nextAudioErrorMessage(ready, 'First'), null)
  assert.equal(nextAudioErrorMessage(pending, 'First'), 'First')
  assert.equal(nextAudioErrorMessage({state: 'initialization', step: 'audio-opening', errorMessage: ''}, 'First'), 'First')
  assert.equal(nextAudioErrorMessage(pending, null), null)
})

test('a status updates the statuses and the audio error together', () => {
  const failed = applySubsystemStatus(noSubsystems(), [audio(SubsystemState.ERROR, 0, 'No device')])
  assert.deepEqual(failed, {statuses: {transceiver: pending, audio: audioError('No device')}, audioErrorMessage: 'No device'})
  // The agent tries the audio again: the error stays until the audio is ready
  const retrying = applySubsystemStatus(failed, [audio(SubsystemState.INITIALIZATION, SubsystemStep.AUDIO_OPENING)])
  assert.equal(retrying.audioErrorMessage, 'No device')
  assert.equal(retrying.statuses?.audio.state, 'initialization')
  const again = applySubsystemStatus(retrying, [audio(SubsystemState.ERROR, 0, 'Still no device')])
  assert.equal(again.audioErrorMessage, 'Still no device')
  const recovered = applySubsystemStatus(again, [audio(SubsystemState.READY)])
  assert.deepEqual(recovered, {statuses: {transceiver: pending, audio: ready}, audioErrorMessage: null})
})

test('a transceiver status leaves the audio error as it is', () => {
  const failed = applySubsystemStatus(noSubsystems(), [audio(SubsystemState.ERROR, 0, 'No device')])
  assert.equal(applySubsystemStatus(failed, [transceiver(SubsystemState.READY)]).audioErrorMessage, 'No device')
})

test('only the status message of the agent changes its subsystems', () => {
  const previous: AgentSubsystems = noSubsystems()
  assert.equal(applyAgentMessage(previous, {case: 'hello', value: {protocolVersionMajor: 1}}), previous)
  assert.equal(applyAgentMessage(previous, {case: undefined}), previous)
  assert.deepEqual(
    applyAgentMessage(previous, {case: 'status', value: {subsystems: [transceiver(SubsystemState.READY)]}}),
    {statuses: {transceiver: ready, audio: pending}, audioErrorMessage: null},
  )
})

test('the connection fails only on an error of the transceiver', () => {
  assert.equal(transceiverFailed(noSubsystems()), false)
  const withTransceiver = (state: number) => applySubsystemStatus(noSubsystems(), [transceiver(state, 0, 'Rig off')])
  assert.equal(transceiverFailed(withTransceiver(SubsystemState.ERROR)), true)
  assert.equal(transceiverFailed(withTransceiver(SubsystemState.INITIALIZATION)), false)
  assert.equal(transceiverFailed(withTransceiver(SubsystemState.READY)), false)
  assert.equal(transceiverFailed(applySubsystemStatus(noSubsystems(), [audio(SubsystemState.ERROR, 0, 'No device')])), false)
})

test('the transceiver is silent without capabilities and without any status', () => {
  const capabilities = {}
  const withStatus = applySubsystemStatus(noSubsystems(), [transceiver(SubsystemState.INITIALIZATION)])
  assert.equal(transceiverSilent(null, noSubsystems()), true)
  assert.equal(transceiverSilent(capabilities, noSubsystems()), false)
  assert.equal(transceiverSilent(null, withStatus), false)
  assert.equal(transceiverSilent(capabilities, withStatus), false)
})

test('the audio error shows on the agent button only while connected', () => {
  const failed = applySubsystemStatus(noSubsystems(), [audio(SubsystemState.ERROR, 0, 'No device')])
  assert.equal(audioUnavailableLabel('CONNECTED', failed), 'Audio unavailable: No device')
  assert.equal(audioUnavailableLabel('CONNECTED', noSubsystems()), null)
  for (const state of ['NOT_CONNECTED', 'INIT', 'SIGNALING', 'SESSION_EXCHANGE', 'FAILED', 'DISCONNECTING']) {
    assert.equal(audioUnavailableLabel(state, failed), null)
  }
})

test('every child is removed, a missing element is ignored', () => {
  const children = ['a', 'b', 'c']
  const element = {
    get firstChild() { return children[0] ?? null },
    removeChild(child: string) { children.splice(children.indexOf(child), 1) },
  }
  removeAllChildren(element)
  assert.deepEqual(children, [])
  removeAllChildren(element)
  assert.doesNotThrow(() => removeAllChildren(null))
})
