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
import axios from 'axios'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {useTestPinia} from '../support/app'
import {recordRequests} from '../support/http'
import {tokenResponse} from '../support/jwt'

const api = 'http://signaling'
let store: ReturnType<typeof useStationsStore>

beforeEach(() => {
  localStorage.clear()
  for (const level of ['log', 'debug'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  useTestPinia()
  store = useStationsStore()
})

const grant = {subject: 'F4XYZ', role: 'OWNER'}
const station = {mainQRZ: 'F4XYZ', description: '', grants: [grant]}
const own = {description: 'Shack'}
const update = {displayName: 'Agent'}
const invitation = {kind: 'LINK', validity: 'PT24H', maxUses: 1, role: 'MEMBER'}

test.each([
  ['createStation', [station], 'post', '/station', station],
  ['takeOwnStation', [own], 'post', '/station/@me', own],
  ['updateStation', ['s1', own], 'put', '/station/s1', own],
  ['getStationGrants', ['s1'], 'get', '/station/s1/grant', undefined],
  ['createStationGrant', ['s1', grant], 'post', '/station/s1/grant', grant],
  ['updateStationGrant', ['s1', 'g1', grant], 'put', '/station/s1/grant/g1', grant],
  ['deleteStationGrant', ['s1', 'g1'], 'delete', '/station/s1/grant/g1', undefined],
  ['getStationAgents', ['s1'], 'get', '/station/s1/agent', undefined],
  ['createStationAgent', ['s1', update], 'post', '/station/s1/agent', update],
  ['updateStationAgent', ['s1', 'a1', update], 'put', '/station/s1/agent/a1', update],
  ['generateStationAgentSecret', ['s1', 'a1'], 'get', '/station/s1/agent/a1/generate-secret', undefined],
  ['deleteStationAgent', ['s1', 'a1'], 'delete', '/station/s1/agent/a1', undefined],
  ['getInvitationLimits', ['s1'], 'get', '/station/s1/invitation/limits', undefined],
  ['getInvitations', ['s1'], 'get', '/station/s1/invitation', undefined],
  ['createInvitation', ['s1', invitation], 'post', '/station/s1/invitation', invitation],
  ['revokeInvitation', ['s1', 'i1'], 'delete', '/station/s1/invitation/i1', undefined],
  ['lookupInvitation', ['code-1'], 'post', '/invitation/lookup', {code: 'code-1'}],
  ['acceptInvitation', ['code-1'], 'post', '/invitation/accept', {code: 'code-1'}],
  ['declineInvitation', ['code-1'], 'post', '/invitation/decline', {code: 'code-1'}],
  ['getPendingInvitations', [], 'get', '/invitation/@me', undefined],
  ['acceptPending', ['i1'], 'post', '/invitation/i1/accept', undefined],
  ['declinePending', ['i1'], 'post', '/invitation/i1/decline', undefined],
] as const)('%s', async (action, args, method, path, body) => {
  const http = recordRequests(store.axiosStore.axios)
  await (store[action] as (...args: readonly unknown[]) => Promise<unknown>)(...args)
  expect(http.last()).toMatchObject({method, url: api + path})
  expect(http.last().body).toEqual(body)
})

test('the preview of an invitation is asked without a token', async () => {
  const post = vi.spyOn(axios, 'post').mockResolvedValue({data: {stationQrz: 'F4XYZ'}})
  const http = recordRequests(store.axiosStore.axios)
  expect(await store.previewInvitation('code-1')).toEqual({stationQrz: 'F4XYZ'})
  expect(post).toHaveBeenCalledWith(`${api}/invitation/preview`, {code: 'code-1'})
  expect(http.requests).toHaveLength(0)
})

/** A server that does not send the role with the stations. */
function withoutRole(grants: object[] | 'refused') {
  const requests: string[] = []
  store.axiosStore.axios.defaults.adapter = async (config) => {
    requests.push(config.url!)
    const isGrant = config.url!.endsWith('/grant')
    if (isGrant && grants === 'refused') throw new Error('403')
    const data = isGrant ? grants : config.url!.endsWith('/station') ? [{id: 's1'}] : {id: 's1'}
    return {data, status: 200, statusText: 'OK', headers: {}, config}
  }
  return requests
}

test.each([
  ['their grant', [{subject: 'F4XYZ', role: 'OWNER'}], 'OWNER'],
  ['no grant of theirs', [{subject: 'F1ABC', role: 'OWNER'}], 'MEMBER'],
  ['grants that cannot be read', 'refused' as const, 'MEMBER'],
])('a station without a role takes it from %s', async (_, grants, role) => {
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  withoutRole(grants)
  expect((await store.getStation('s1')).role).toBe(role)
  expect((await store.getStations())[0].role).toBe(role)
})

test('the grants are not asked when the server gives the role', async () => {
  const http = recordRequests(store.axiosStore.axios, {id: 's1', role: 'MEMBER'})
  expect((await store.getStation('s1')).role).toBe('MEMBER')
  expect(http.requests).toHaveLength(1)
})
