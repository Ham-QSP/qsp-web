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
import {useUsersStore} from '@/stores/users'
import {useTestPinia} from '../support/app'
import {recordRequests} from '../support/http'

const api = 'http://auth'
let store: ReturnType<typeof useUsersStore>

beforeEach(() => {
  for (const level of ['log', 'debug'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  useTestPinia()
  store = useUsersStore()
})

const password = {currentPassword: 'old', newPassword: 'new'}
const create = {username: 'F4XYZ', password: 'secret', email: 'f4@example.org', enabled: true}
const update = {email: 'f4@example.org', enabled: true, emailValidated: true, roles: ['USER'], password: null}

test.each([
  ['getUsers', [], 'get', '/users', undefined],
  ['getCurrentUser', [], 'get', '/users/@me', undefined],
  ['changeCurrentUserPassword', [password], 'put', '/users/@me/password', password],
  ['getUser', ['u1'], 'get', '/users/u1', undefined],
  ['createUser', [create], 'post', '/users', create],
  ['updateUser', ['u1', update], 'put', '/users/u1', update],
  ['getRoles', [], 'get', '/roles', undefined],
  ['deleteUser', ['u1'], 'delete', '/users/u1', undefined],
] as const)('%s', async (action, args, method, path, body) => {
  const http = recordRequests(store.axiosStore.axios)
  await (store[action] as (...args: readonly unknown[]) => Promise<unknown>)(...args)
  expect(http.last()).toMatchObject({method, url: api + path})
  expect(http.last().body).toEqual(body)
})

test('a user is searched by email', async () => {
  const http = recordRequests(store.axiosStore.axios, [])
  await store.searchUsers('f4@example.org')
  expect(http.last()).toMatchObject({method: 'get', url: `${api}/users/search`, params: {email: 'f4@example.org'}})
})
