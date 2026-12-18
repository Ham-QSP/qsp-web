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
import {agentSettingsPage, connectionSteps, rigOverlay, type RigConnection} from '../src/rig/rigOverlay.ts'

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
