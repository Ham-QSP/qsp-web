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
import {AgentSubsystem, RigTransmitAction, SubsystemState} from '@ham-qsp/proto-files'
import {TRANSCEIVER_ANSWER_TIMEOUT_MS, useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore} from '@/stores/agentControl'
import {useTransmitStore} from '@/stores/transmit'
import type {AgentSessionDetail} from '@/components/agent/Signaling'
import {useTestPinia} from '../support/app'
import {agentBytes, fakeDataChannel, transceiverBytes} from '../support/agent'
import {installFakeMicrophone, installFakeWorker} from '../support/microphone'
import {installFakeWebRtc} from '../support/webrtc'

const agent = {id: 'session-1', name: 'Shack'} as AgentSessionDetail
const other = {id: 'session-2', name: 'Remote'} as AgentSessionDetail

let store: ReturnType<typeof useAgentConnectionStore>
let webrtc: ReturnType<typeof installFakeWebRtc>
let post: ReturnType<typeof vi.fn>

function setUp(config = {}) {
  useTestPinia(config)
  store = useAgentConnectionStore()
  post = vi.fn().mockResolvedValue({data: {serverSdp: 'agent-sdp'}})
  vi.spyOn(store.axiosStore.axios, 'post').mockImplementation(post as never)
}

beforeEach(() => {
  for (const level of ['log', 'debug', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  webrtc = installFakeWebRtc()
  document.body.innerHTML = '<div id="remoteTracks"></div>'
  setUp()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const connection = () => webrtc.connections.at(-1)!
const tracks = () => document.getElementById('remoteTracks')!.children
const transceiverError = () => agentBytes({
  case: 'status',
  value: {subsystems: [{subsystem: AgentSubsystem.TRANSCEIVER, state: SubsystemState.ERROR, errorMessage: 'rig off'}]},
})

test('the connection goes through its steps', async () => {
  store.connectToAgent(agent)
  expect(store.agentConnectionState.state).toBe('INIT')
  const pc = connection()
  pc.onicecandidate?.({candidate: {}})
  expect(post).not.toHaveBeenCalled()
  await pc.offered()
  pc.gatheringDone()
  expect(store.agentConnectionState.state).toBe('SIGNALING')
  await vi.waitFor(() => expect(store.agentConnectionState.state).toBe('SESSION_EXCHANGE'))
  expect(post).toHaveBeenCalledWith('http://signaling/client/signal', {agentSessionId: 'session-1', clientSdp: 'client-sdp'})
  expect(pc.remoteDescription).toMatchObject({type: 'answer', sdp: 'agent-sdp'})
  pc.becomes('connected')
  expect(store.agentConnectionState).toMatchObject({
    state: 'CONNECTED', agent: {id: 'session-1'}, progress: {signaled: true, sessionEstablished: true},
  })
})

test.each([
  ['a refused signaling', () => post.mockRejectedValue(new Error('500'))],
  ['a refused answer', () => { connection().refusesAnswer = true }],
])('%s fails the connection', async (_, break_) => {
  store.connectToAgent(agent)
  break_()
  await connection().offered()
  connection().gatheringDone()
  await vi.waitFor(() => expect(store.agentConnectionState.state).toBe('FAILED'))
})

test('a lost session fails the connection', () => {
  store.connectToAgent(agent)
  connection().becomes('connected')
  connection().becomes('failed')
  expect(store.agentConnectionState.state).toBe('FAILED')
})

test('the events of an earlier connection are ignored', () => {
  store.connectToAgent(agent)
  store.disconnectFromAgent()
  store.connectToAgent(other)
  webrtc.connections[0].becomes('failed')
  expect(store.agentConnectionState).toMatchObject({state: 'INIT', agent: {id: 'session-2'}})
})

/** Connects to an agent, asks its answer, then goes to another agent before the answer comes. */
async function leaveWhileSignaling() {
  let settle!: {answer: () => void, refuse: () => void}
  post.mockImplementationOnce(() => new Promise((resolve, reject) => {
    settle = {answer: () => resolve({data: {serverSdp: 'late-sdp'}}), refuse: () => reject(new Error('504'))}
  }))
  store.connectToAgent(agent)
  const earlier = connection()
  await earlier.offered()
  earlier.gatheringDone()
  store.disconnectFromAgent()
  store.connectToAgent(other)
  return {earlier, settle}
}

test.each(['answer', 'refuse'] as const)('a late %s of the signaling does not change the new connection', async (how) => {
  const {earlier, settle} = await leaveWhileSignaling()
  settle[how]()
  await new Promise((resolve) => setTimeout(resolve))
  expect(store.agentConnectionState).toMatchObject({state: 'INIT', progress: {signaled: false}})
  expect(earlier.remoteDescription).toBeNull()
})

test('the late events of an earlier connection leave the new one alone', async () => {
  const control = useAgentControlStore()
  const {earlier} = await leaveWhileSignaling()
  const channel = {readyState: 'open', send: vi.fn()} as unknown as RTCDataChannel
  connection().dataChannel = channel
  earlier.dataChannel.onopen!(new Event('open'))
  expect(control.vfoState).toBeNull()
  earlier.receiveTrack(false)
  expect(tracks()).toHaveLength(0)
  expect(store.agentConnectionState.progress.audioFlowing).toBe(false)
  control.registerDataChannel(channel)
  earlier.dataChannel.onmessage!({data: transceiverBytes({case: 'frequencyMessage', value: {frequency: 7100000n}})} as MessageEvent)
  earlier.dataChannel.onclose!(new Event('close'))
  await new Promise((resolve) => setTimeout(resolve))
  expect(control.vfoState?.frequency).toBe(0)
})

test('an earlier gathering that ends late asks nothing', async () => {
  store.connectToAgent(agent)
  const earlier = connection()
  await earlier.offered()
  store.disconnectFromAgent()
  store.connectToAgent(other)
  earlier.gatheringDone()
  expect(post).not.toHaveBeenCalled()
  expect(store.agentConnectionState.state).toBe('INIT')
})

test('the data channel gives the control of the rig, and takes it back', async () => {
  const control = useAgentControlStore()
  store.connectToAgent(agent)
  const {dataChannel} = connection()
  dataChannel.onopen!(new Event('open'))
  dataChannel.onmessage!({data: transceiverBytes({case: 'frequencyMessage', value: {frequency: 7100000n}})} as MessageEvent)
  await vi.waitFor(() => expect(control.vfoState?.frequency).toBe(7_100_000))
  dataChannel.onclose!(new Event('close'))
  expect(control.vfoState).toBeNull()
})

test('an unreadable message is logged, not thrown', async () => {
  store.connectToAgent(agent)
  const {dataChannel} = connection()
  dataChannel.onopen!(new Event('open'))
  dataChannel.onmessage!({data: new Uint8Array([255, 255, 255])} as MessageEvent)
  await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith('Failed to handle an agent control message', expect.anything()))
})

test('a transceiver in error closes the connection and keeps the cause', async () => {
  store.connectToAgent(agent)
  const pc = connection()
  pc.dataChannel.onopen!(new Event('open'))
  pc.receiveTrack(false)
  pc.dataChannel.onmessage!({data: transceiverError()} as MessageEvent)
  await vi.waitFor(() => expect(store.agentConnectionState.state).toBe('FAILED'))
  expect(pc.closed).toBe(true)
  expect(tracks()).toHaveLength(0)
  expect(useAgentControlStore().subsystems.statuses?.transceiver.errorMessage).toBe('rig off')
})

test('a silent transceiver times out', () => {
  vi.useFakeTimers()
  store.connectToAgent(agent)
  connection().becomes('connected')
  vi.advanceTimersByTime(TRANSCEIVER_ANSWER_TIMEOUT_MS - 1)
  expect(store.agentConnectionState.progress.transceiverTimedOut).toBe(false)
  vi.advanceTimersByTime(1)
  expect(store.agentConnectionState.progress.transceiverTimedOut).toBe(true)
})

test.each([
  ['the capabilities came', () => { useAgentControlStore().transceiverCapabilities = {} as never }],
  ['the connection was left', () => store.disconnectFromAgent()],
])('no time out when %s', (_, then) => {
  vi.useFakeTimers()
  store.connectToAgent(agent)
  connection().becomes('connected')
  then()
  vi.advanceTimersByTime(TRANSCEIVER_ANSWER_TIMEOUT_MS)
  expect(store.agentConnectionState.progress.transceiverTimedOut).toBe(false)
})

test('the audio is played, and flows once unmuted', () => {
  store.connectToAgent(agent)
  const track = connection().receiveTrack(true)
  expect(tracks()).toHaveLength(1)
  expect(tracks()[0].tagName).toBe('AUDIO')
  expect(store.agentConnectionState.progress.audioFlowing).toBe(false)
  track.dispatchEvent(new Event('unmute'))
  expect(store.agentConnectionState.progress.audioFlowing).toBe(true)
})

test('an audio already there flows at once', () => {
  store.connectToAgent(agent)
  connection().receiveTrack(false)
  expect(store.agentConnectionState.progress.audioFlowing).toBe(true)
})

test('disconnecting closes everything', () => {
  store.connectToAgent(agent)
  const pc = connection()
  pc.receiveTrack(false)
  store.continueWithoutAudio()
  expect(store.agentConnectionState.progress.audioErrorDismissed).toBe(true)
  store.disconnectFromAgent()
  expect(pc.closed).toBe(true)
  expect(store.peerConnection).toBeNull()
  expect(tracks()).toHaveLength(0)
  expect(store.agentConnectionState).toMatchObject({
    state: 'NOT_CONNECTED', agent: null, progress: {audioFlowing: false, audioErrorDismissed: false},
  })
})

/** Connected to the agent, and on the air with the microphone. */
async function transmitThroughAgent() {
  const browser = installFakeMicrophone()
  const {workers} = installFakeWorker()
  store.connectToAgent(agent)
  const pc = connection()
  const {channel, last} = fakeDataChannel()
  // What was sent, and whether the connection was still open then
  const orders: {action: unknown, closed: boolean}[] = []
  const {send} = channel
  channel.send = (message) => {
    send.call(channel, message as never)
    try {
      orders.push({action: last().value.action, closed: pc.closed})
    } catch { /* the hello */ }
  }
  Object.assign(channel, {onclose: pc.dataChannel.onclose})
  const control = useAgentControlStore()
  control.registerDataChannel(channel)
  control.transceiverCapabilities = {transmit: {allowed: true}} as never
  useTransmitStore().press()
  await vi.waitFor(() => expect(orders).toEqual([{action: RigTransmitAction.START, closed: false}]))
  return {pc, orders, browser, workers}
}

const stopped = {action: RigTransmitAction.STOP, closed: false}

test('the voice goes through the connection', async () => {
  const {pc, browser} = await transmitThroughAgent()
  expect(pc.sender.track).toBe(browser.contexts[0].sent)
})

test('disconnecting stops the transmission first', async () => {
  const {pc, orders, browser, workers} = await transmitThroughAgent()
  store.disconnectFromAgent()
  expect(orders.slice(1)).toEqual([stopped])
  expect(pc.closed).toBe(true)
  expect(browser.tracks[0].readyState).toBe('ended')
  expect(workers[0].terminated).toBe(true)
  expect(store.audioSender).toBeNull()
})

test('a transceiver in error stops the transmission before the connection is closed', async () => {
  const {pc, orders, browser} = await transmitThroughAgent()
  pc.dataChannel.onmessage!({data: transceiverError()} as MessageEvent)
  await vi.waitFor(() => expect(pc.closed).toBe(true))
  expect(orders.slice(1)).toEqual([stopped])
  expect(browser.tracks[0].readyState).toBe('ended')
})

test.each([
  ['disconnected', 'live', false],
  ['failed', 'ended', true],
] as const)('a connection that becomes %s stops the transmission', async (state, microphone, terminated) => {
  const {pc, orders, browser, workers} = await transmitThroughAgent()
  pc.becomes(state)
  expect(orders.slice(1)).toEqual([stopped])
  expect(workers[0].terminated).toBe(terminated)
  expect(browser.tracks[0].readyState).toBe(microphone)
})

test('the online agents and the server description are read', async () => {
  const get = vi.spyOn(store.axiosStore.axios, 'get').mockResolvedValue({data: [agent]})
  expect(await store.getOnlineAgents()).toEqual([agent])
  expect(get).toHaveBeenLastCalledWith('http://signaling/agent/online')
  get.mockResolvedValue({data: {name: 'QSP'}})
  expect(await store.getQspServerInfo()).toEqual({name: 'QSP'})
  expect(get).toHaveBeenLastCalledWith('http://signaling/server/description')
})

test('a missing signaling prefix is said', () => {
  setUp({signalingServerPrefix: ''})
  expect(() => store.signalingUrl('/station')).toThrow('Signaling server prefix is not configured')
})
