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
import {ref} from 'vue'
import {flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import AgentDetailSettings from '@/components/settings/station/AgentDetailSettings.vue'
import {type Station, stationKey} from '@/components/settings/station/Station'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {ConnectionState} from '@/components/agent/Signaling'
import {button, field, mountApp, useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

let pinia: Pinia
let stations: ReturnType<typeof useStationsStore>
let connection: ReturnType<typeof useAgentConnectionStore>

const agent = {
  id: 'a1', displayName: 'Shack', secret: null, sessionId: 'session-1', sessionName: 'qsp-pi',
  sessionDescription: 'On the desk', sessionVersion: '0.7.1', sessionType: 'qsp-remote-agent',
}
const session = {id: 'session-1', name: 'qsp-pi'}
const refused = (message: string) => ({response: {status: 500, data: {message}}})

beforeEach(() => {
  localStorage.clear()
  for (const name of ['log', 'debug'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  pinia = useTestPinia()
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  stations = useStationsStore()
  connection = useAgentConnectionStore()
  vi.spyOn(stations, 'getStationAgents').mockResolvedValue([agent as never])
  vi.spyOn(connection, 'getOnlineAgents').mockResolvedValue([])
  vi.spyOn(connection, 'connectToAgent').mockImplementation(() => {})
  vi.spyOn(connection, 'disconnectFromAgent').mockImplementation(() => {})
})

async function open(id = 'a1', role = 'OWNER') {
  const station = ref({id: 's1', role} as Station)
  return mountApp(AgentDetailSettings, {pinia, props: {stationId: 's1', id}, provide: {[stationKey as symbol]: station}})
}

const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const has = (label: string) => [...document.body.querySelectorAll('button')].some((node) => node.textContent?.trim() === label)

async function press(label: string) {
  await button(label).trigger('click')
  await flushPromises()
}

const submit = async () => {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit'))
  await flushPromises()
}

test('a new agent shows its secret once created, and keeps it on its page', async () => {
  const create = vi.spyOn(stations, 'createStationAgent').mockResolvedValue({...agent, secret: 's3cret'} as never)
  const {wrapper, router} = await open('new')
  await field('Display name').setValue(' Shack ')
  await submit()
  expect(create).toHaveBeenCalledWith('s1', {displayName: 'Shack'})
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/station/s1/agents/a1'))
  await wrapper.setProps({id: 'a1'})
  await flushPromises()
  expect(field('Secret').element.value).toBe('s3cret')
  expect(field('Secret').element.type).toBe('text')
  expect(text()).toContain('Copy it now and configure it in the agent')
})

test('the secret of an agent does not show on another one', async () => {
  vi.spyOn(stations, 'createStationAgent').mockResolvedValue({...agent, secret: 's3cret'} as never)
  vi.mocked(stations.getStationAgents).mockResolvedValue([{...agent, id: 'a2'} as never])
  const {wrapper} = await open('new')
  await field('Display name').setValue('Shack')
  await submit()
  await wrapper.setProps({id: 'a2'})
  await flushPromises()
  expect(text()).not.toContain('Secret Copy')
  expect(document.body.querySelector('input[readonly]')).toBeNull()
})

test('renaming needs another name of 1 to 100 characters', async () => {
  const update = vi.spyOn(stations, 'updateStationAgent').mockResolvedValue({displayName: 'Attic'} as never)
  await open()
  const save = () => button('Save').element.disabled
  expect(save()).toBe(true)
  for (const [name, disabled] of [['', true], ['x'.repeat(101), true], [' Shack ', true], ['Attic', false]] as const) {
    await field('Display name').setValue(name)
    expect(save(), name).toBe(disabled)
  }
  await submit()
  expect(update).toHaveBeenCalledWith('s1', 'a1', {displayName: 'Attic'})
  expect(save()).toBe(true)
  expect(text()).toContain('qsp-pi')
})

test('regenerating the secret asks first, then shows it', async () => {
  const generate = vi.spyOn(stations, 'generateStationAgentSecret').mockResolvedValue({...agent, secret: 'n3w'} as never)
  await open()
  await press('Regenerate secret')
  expect(generate).not.toHaveBeenCalled()
  await press('Regenerate')
  expect(generate).toHaveBeenCalledWith('s1', 'a1')
  expect(field('Secret').element.value).toBe('n3w')
})

test('deleting asks first, then goes back to the agents', async () => {
  const remove = vi.spyOn(stations, 'deleteStationAgent').mockResolvedValue()
  const {router} = await open()
  await press('Delete')
  expect(text()).toContain('Delete Shack? This cannot be undone.')
  expect(remove).not.toHaveBeenCalled()
  const confirm = [...document.body.querySelectorAll<HTMLButtonElement>('.v-overlay button')]
    .find((node) => node.textContent?.trim() === 'Delete')!
  confirm.click()
  await flushPromises()
  expect(remove).toHaveBeenCalledWith('s1', 'a1')
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/station/s1/agents'))
})

test.each([
  ['a renaming', async () => {
    vi.spyOn(stations, 'updateStationAgent').mockRejectedValue(refused('No'))
    await field('Display name').setValue('Attic')
    await submit()
  }],
  ['a regeneration', async () => {
    vi.spyOn(stations, 'generateStationAgentSecret').mockRejectedValue(refused('No'))
    await press('Regenerate secret')
    await press('Regenerate')
  }],
  ['a deletion', async () => {
    vi.spyOn(stations, 'deleteStationAgent').mockRejectedValue(refused('No'))
    await press('Delete')
    const confirm = [...document.body.querySelectorAll<HTMLButtonElement>('.v-overlay button')]
      .find((node) => node.textContent?.trim() === 'Delete')!
    confirm.click()
    await flushPromises()
  }],
])('%s refused is said', async (_, act) => {
  await open()
  await act()
  expect(document.body.querySelector('.v-alert')?.textContent).toContain('No')
})

test('an online agent can be connected', async () => {
  vi.mocked(connection.getOnlineAgents).mockResolvedValue([session as never])
  await open()
  expect(text()).toContain('Online')
  await press('Connect')
  expect(connection.connectToAgent).toHaveBeenCalledWith(session)
})

test('the connected agent can be disconnected', async () => {
  vi.mocked(connection.getOnlineAgents).mockResolvedValue([session as never])
  connection.agentConnectionState.state = ConnectionState.CONNECTED
  connection.agentConnectionState.agent = session as never
  await open()
  expect(has('Connect')).toBe(false)
  await press('Disconnect')
  expect(connection.disconnectFromAgent).toHaveBeenCalled()
})

test('an offline agent has neither button', async () => {
  await open()
  expect(text()).toContain('Offline')
  expect(has('Connect')).toBe(false)
  expect(has('Disconnect')).toBe(false)
})

test('a member reads the agent without any action', async () => {
  await open('a1', 'MEMBER')
  expect(text()).toContain('Shack')
  for (const label of ['Save', 'Delete', 'Regenerate secret']) expect(has(label), label).toBe(false)
})

test('only an owner creates an agent', async () => {
  await open('new', 'MEMBER')
  expect(text()).toContain('Only the station owner can create an agent.')
})

test('an agent that is not there is said', async () => {
  await open('a9')
  expect(text()).toContain('Agent not found.')
})

test('a failed loading is said', async () => {
  vi.mocked(stations.getStationAgents).mockRejectedValue(refused('Server down'))
  await open()
  expect(text()).toContain('Server down')
})

test('a signed out user loads nothing', async () => {
  await useAuthentStore().logout()
  await open()
  expect(text()).toContain('Log in to see the agent details.')
  expect(stations.getStationAgents).not.toHaveBeenCalled()
})
