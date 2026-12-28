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
import {defineComponent, h} from 'vue'
import {flushPromises, mount, type VueWrapper} from '@vue/test-utils'
import {createMemoryHistory, createRouter, RouterView} from 'vue-router'
import {createVuetify} from 'vuetify'
import {RigTransmitEnd, RigTransmitState} from '@ham-qsp/proto-files'
import RigPage from '@/pages/rig.vue'
import TransceiverControl from '@/components/TransceiverControl.vue'
import {ConnectionState} from '@/components/agent/Signaling'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore} from '@/stores/agentControl'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'
import {useStationsStore} from '@/stores/stations'
import {useTransmitStore} from '@/stores/transmit'
import {useTestPinia} from '../support/app'
import {fakeDataChannel, transceiverBytes} from '../support/agent'

const BUSY = 'The radio is busy'
let control: ReturnType<typeof useAgentControlStore>
let transmit: ReturnType<typeof useTransmitStore>
let router: ReturnType<typeof createRouter>
let page: VueWrapper

beforeEach(async () => {
  for (const name of ['log', 'debug', 'warn'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  const pinia = useTestPinia()
  vi.spyOn(useOnlineAgentsStore(), 'refresh').mockResolvedValue()
  vi.spyOn(useStationsStore(), 'getStations').mockResolvedValue([])
  control = useAgentControlStore()
  transmit = useTransmitStore()
  control.registerDataChannel(fakeDataChannel().channel)
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {path: '/', component: {template: '<i/>'}},
      {path: '/rig', component: RigPage},
      // A page whose code never comes
      {path: '/slow', component: () => new Promise<never>(() => {})},
    ],
  })
  await router.push('/rig')
  page = mount(defineComponent({render: () => h(RouterView)}), {
    attachTo: document.body, global: {plugins: [pinia, createVuetify(), router]},
  })
  await flushPromises()
})

const says = async (value: object) => {
  await control.messageReceived(transceiverBytes({case: 'transmitStateMessage', value}))
  await flushPromises()
}
const message = () => document.body.querySelector('.v-alert')?.textContent?.trim() ?? null

async function dismiss() {
  document.body.querySelector<HTMLButtonElement>('.v-alert button')!.click()
  await flushPromises()
  expect(message()).toBeNull()
}

test('two identical refusals each show their message', async () => {
  expect(message()).toBeNull()
  await says({state: RigTransmitState.RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
  expect(message()).toBe(BUSY)
  await dismiss()
  await says({state: RigTransmitState.RECEIVE, end: RigTransmitEnd.REFUSED_BUSY})
  expect(message()).toBe(BUSY)
})

test('what the transmit store says is shown, again when it says it twice, until it has nothing to say', async () => {
  transmit.error = 'No microphone'
  await flushPromises()
  expect(message()).toBe('No microphone')
  await dismiss()
  // As a second press that fails at once
  transmit.error = null
  transmit.error = 'No microphone'
  await flushPromises()
  expect(message()).toBe('No microphone')
  transmit.error = null
  await flushPromises()
  expect(message()).toBeNull()
})

test('the cut of the own transmission is told', async () => {
  await says({state: RigTransmitState.TRANSMIT, own: true})
  await says({state: RigTransmitState.RECEIVE, end: RigTransmitEnd.TIME_LIMIT})
  expect(message()).toBe('Transmission stopped: time limit reached')
})

test('the cut of another client is not, nor a normal end', async () => {
  await says({state: RigTransmitState.TRANSMIT, own: false})
  await says({state: RigTransmitState.RECEIVE, end: RigTransmitEnd.CLIENT_GONE})
  expect(message()).toBeNull()
  await says({state: RigTransmitState.TRANSMIT, own: true})
  await says({state: RigTransmitState.RECEIVE, end: RigTransmitEnd.RELEASED})
  expect(message()).toBeNull()
})

test('a new connection starts without the message of the previous one', async () => {
  transmit.error = 'Lost'
  await flushPromises()
  control.unregisterDataChannel()
  await flushPromises()
  expect(message()).toBe('Lost')
  control.registerDataChannel(fakeDataChannel().channel)
  await flushPromises()
  expect(message()).toBeNull()
})

test('an overlay that comes over the display stops at once: TX is out of reach', async () => {
  const connection = useAgentConnectionStore()
  connection.agentConnectionState.state = ConnectionState.CONNECTED
  Object.assign(connection.agentConnectionState.progress, {signaled: true, sessionEstablished: true, audioFlowing: true})
  control.transceiverCapabilities = {rxFrequencyRanges: [], filters: [], receiver: {levels: {}, functions: {}, preampDb: [], attenuatorDb: []}, transmit: null} as never
  await flushPromises()
  expect(document.body.querySelector('.connection-card')).toBeNull()
  const display = page.findComponent(TransceiverControl)
  expect(display.props('covered')).toBe(false)
  const stop = vi.spyOn(transmit, 'stopNow').mockImplementation(() => {})
  control.subsystems.statuses = {transceiver: null, audio: {state: 'error', errorMessage: 'No device'}} as never
  await flushPromises()
  expect(document.body.querySelector('.connection-card')).not.toBeNull()
  expect(stop).toHaveBeenCalledTimes(1)
  // The space bar does not transmit either
  expect(display.props('covered')).toBe(true)
})

test('leaving the page stops at once, without waiting for the next page', async () => {
  const stop = vi.spyOn(transmit, 'stopNow').mockImplementation(() => {})
  void router.push('/slow')
  await flushPromises()
  expect(stop).toHaveBeenCalled()
})
