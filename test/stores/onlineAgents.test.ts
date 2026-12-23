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
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAuthentStore} from '@/stores/authent'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'
import {EventStreamRefused, type EventStreamOptions, streamEvents} from '@/utils/eventStream'
import {useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

vi.mock('@/utils/eventStream', async (original) => ({
  ...await original<typeof import('@/utils/eventStream')>(),
  streamEvents: vi.fn(),
}))

const agents = [{id: 'session-1', name: 'Shack'}]

let store: ReturnType<typeof useOnlineAgentsStore>
let stream: {options: EventStreamOptions, end: () => void, fail: (error: unknown) => void}

beforeEach(() => {
  localStorage.clear()
  for (const level of ['log', 'debug', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  vi.mocked(streamEvents).mockReset().mockImplementation((options) => new Promise<void>((end, fail) => {
    stream = {options, end, fail}
  }))
  useTestPinia()
  store = useOnlineAgentsStore()
})

const receive = (event: string, data: unknown) => stream.options.onEvent({event, data: JSON.stringify(data)})

test('an event of the stream gives the list', () => {
  store.start()
  expect(stream.options.url).toBe('http://signaling/agent/online')
  receive('other', agents)
  expect(store.live).toBe(false)
  receive('agents', agents)
  expect(store.agents).toEqual(agents)
  expect(store.live).toBe(true)
})

test('each connection of the stream asks for a token', async () => {
  store.start()
  const headers = stream.options.headers as () => Promise<Record<string, string>>
  expect(await headers()).toEqual({})
  const token = tokenResponse()
  useAuthentStore().handleSuccessTokenResponseAcquisition(token)
  expect(await headers()).toEqual({Authorization: `Bearer ${token.access_token}`})
})

test('a live list is not refreshed, a lost stream is', async () => {
  const load = vi.spyOn(useAgentConnectionStore(), 'getOnlineAgents').mockResolvedValue([])
  store.start()
  receive('agents', agents)
  await store.refresh()
  expect(load).not.toHaveBeenCalled()
  stream.options.onDisconnect!(new Error('lost'), 1000)
  expect(store.live).toBe(false)
  await store.refresh()
  expect(load).toHaveBeenCalled()
  expect(store.agents).toEqual([])
})

test('a list that cannot be loaded keeps the one shown', async () => {
  vi.spyOn(useAgentConnectionStore(), 'getOnlineAgents').mockRejectedValue(new Error('500'))
  store.agents = agents as never
  await store.refresh()
  expect(store.agents).toEqual(agents)
})

test('starting twice opens one stream', () => {
  store.start()
  store.start()
  expect(streamEvents).toHaveBeenCalledTimes(1)
})

test('stopping aborts the stream and empties the list', () => {
  store.start()
  receive('agents', agents)
  store.stop()
  expect(stream.options.signal.aborted).toBe(true)
  expect(store.agents).toEqual([])
  expect(store.live).toBe(false)
})

test.each([
  ['refused', new EventStreamRefused(403)],
  ['stopped by an error', new Error('boom')],
])('a stream %s resets the store, which can start again', async (_, error) => {
  store.start()
  receive('agents', agents)
  stream.fail(error)
  await vi.waitFor(() => expect(store.controller).toBeNull())
  expect(store.agents).toEqual([])
  store.start()
  expect(streamEvents).toHaveBeenCalledTimes(2)
})

test('the end of an earlier stream does not reset the next one', async () => {
  store.start()
  const first = stream
  store.stop()
  store.start()
  receive('agents', agents)
  first.end()
  await new Promise((resolve) => setTimeout(resolve))
  expect(store.agents).toEqual(agents)
})
