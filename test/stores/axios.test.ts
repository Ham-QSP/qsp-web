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
import type {InternalAxiosRequestConfig} from 'axios'
import {useAuthentStore} from '@/stores/authent'
import {useAxiosStore} from '@/stores/Axios'
import {useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

beforeEach(() => {
  localStorage.clear()
  useTestPinia()
  for (const level of ['log', 'debug'] as const) vi.spyOn(console, level).mockImplementation(() => {})
})

/** The configuration of a request as the server would get it. */
async function sent(): Promise<InternalAxiosRequestConfig> {
  const response = await useAxiosStore().axios.get('http://signaling/station', {
    adapter: async (config) => ({data: null, status: 200, statusText: 'OK', headers: {}, config}),
  })
  return response.config
}

test('a signed in user sends their token', async () => {
  const token = tokenResponse()
  useAuthentStore().handleSuccessTokenResponseAcquisition(token)
  expect((await sent()).headers.Authorization).toBe(`Bearer ${token.access_token}`)
})

test('a signed out user sends none', async () => {
  expect((await sent()).headers.Authorization).toBeUndefined()
})
