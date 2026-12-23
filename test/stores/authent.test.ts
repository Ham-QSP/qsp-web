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
import axios from 'axios'
import {generateChallenge, useAuthentStore} from '@/stores/authent'
import {useTestPinia} from '../support/app'
import {jwt, tokenResponse} from '../support/jwt'

let store: ReturnType<typeof useAuthentStore>
const channels: FakeBroadcastChannel[] = []

class FakeBroadcastChannel {
  onmessage: ((message: {data: string}) => void) | null = null
  constructor(public name: string) {
    channels.push(this)
  }
}

function popupSays(message: object) {
  channels.at(-1)!.onmessage!({data: JSON.stringify(message)})
}

function setUp(config = {}) {
  useTestPinia(config)
  store = useAuthentStore()
}

beforeEach(() => {
  localStorage.clear()
  channels.length = 0
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  vi.stubGlobal('open', vi.fn(() => ({})))
  for (const level of ['log', 'debug', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  setUp()
})

afterEach(() => localStorage.clear())

const answer = (data: object) => vi.spyOn(axios, 'post').mockResolvedValue({data})

test('the PKCE challenge is the one of RFC 7636', async () => {
  expect(await generateChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'))
    .toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
})

test('signing up opens the popup with PKCE and the invitation', async () => {
  await store.login('create', 'inv-1')
  const [target, name, features] = vi.mocked(window.open).mock.calls[0]
  const url = new URL(String(target))
  expect(url.origin + url.pathname).toBe('http://auth/oauth2/authorize')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: 'portal',
    redirect_uri: 'http://portal/login-redirect.html',
    response_type: 'code',
    scope: 'openid',
    code_challenge: await generateChallenge(store.codeVerifier),
    code_challenge_method: 'S256',
    state: localStorage.getItem('authState'),
    prompt: 'create',
    invitation: 'inv-1',
  })
  expect(name).toBe('qsp-login')
  expect(features).toContain('height=600')
})

test('signing in asks for no prompt nor invitation', async () => {
  await store.login()
  const url = new URL(String(vi.mocked(window.open).mock.calls[0][0]))
  expect(url.searchParams.has('prompt')).toBe(false)
  expect(url.searchParams.has('invitation')).toBe(false)
})

test('the code of the popup signs the user in', async () => {
  const post = answer(tokenResponse())
  await store.init()
  await store.login()
  popupSays({action: 'AUTHORIZATION_CODE', code: 'code-1'})
  await vi.waitFor(() => expect(store.isAuthenticated()).toBe(true))
  expect(post.mock.calls[0][0]).toBe('http://auth/oauth2/token')
  expect(Object.fromEntries(post.mock.calls[0][1] as URLSearchParams)).toEqual({
    grant_type: 'authorization_code', client_id: 'portal', code_verifier: store.codeVerifier, code: 'code-1',
    redirect_uri: 'http://portal/login-redirect.html',
  })
  expect(store.account).toEqual({name: 'F4XYZ', roles: ['ADMIN']})
})

test('a blocked popup gives the login up', async () => {
  vi.stubGlobal('open', vi.fn(() => null))
  const post = answer(tokenResponse())
  await store.init()
  await store.login()
  expect(localStorage.getItem('authState')).toBeNull()
  popupSays({action: 'AUTHORIZATION_CODE', code: 'code-1'})
  expect(post).not.toHaveBeenCalled()
})

test.each([
  ['a code nobody asked for', {action: 'AUTHORIZATION_CODE', code: 'code-1'}, false],
  ['an error of the popup', {action: 'AUTHENTICATION_ERROR', error: 'denied'}, true],
  ['an unknown message', {action: 'OTHER'}, true],
])('%s leaves the user signed out', async (_, message, loginFirst) => {
  const post = answer(tokenResponse())
  await store.init()
  if (loginFirst) await store.login()
  popupSays(message)
  popupSays({action: 'AUTHORIZATION_CODE', code: 'code-2'})
  expect(post).not.toHaveBeenCalled()
  expect(store.isAuthenticated()).toBe(false)
})

test('the stored session comes back', async () => {
  const stored = tokenResponse()
  localStorage.setItem('tokenResponse', JSON.stringify(stored))
  const post = answer(tokenResponse())
  await store.init()
  await store.whenReady()
  expect(store.isAuthenticated()).toBe(true)
  expect(await store.acquireOrRefreshToken()).toBe(stored.access_token)
  expect(post).not.toHaveBeenCalled()
})

test('an expired token is refreshed', async () => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse({exp: 1}))
  const fresh = tokenResponse()
  const post = answer(fresh)
  expect(await store.acquireOrRefreshToken()).toBe(fresh.access_token)
  expect(String(post.mock.calls[0][1])).toBe('grant_type=refresh_token&client_id=portal&refresh_token=refresh-1')
  expect(JSON.parse(localStorage.getItem('tokenResponse')!)).toEqual(fresh)
})

test.each([
  ['is not a JWT', 'opaque'],
  ['has no expiry', jwt({sub: 'F4XYZ'})],
  ['cannot be decoded', 'a.%%%.c'],
])('a stored token that %s is refreshed', async (_, access_token) => {
  localStorage.setItem('tokenResponse', JSON.stringify(tokenResponse({}, {access_token})))
  const post = answer(tokenResponse())
  await store.init()
  expect(post).toHaveBeenCalledTimes(1)
  expect(store.isAuthenticated()).toBe(true)
})

test.each([
  ['unreadable', () => localStorage.setItem('tokenResponse', '{oops')],
  ['refused by the server', () => {
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('400'))
    localStorage.setItem('tokenResponse', JSON.stringify(tokenResponse({exp: 1})))
  }],
  ['the JSON null', () => localStorage.setItem('tokenResponse', 'null')],
])('a stored token that is %s is dropped, and the application starts signed out', async (_, store_) => {
  store_()
  await store.init()
  await store.whenReady()
  expect(store.isAuthenticated()).toBe(false)
  expect(localStorage.getItem('tokenResponse')).toBeNull()
})

test('a user signed out has no token', async () => {
  expect(await store.acquireOrRefreshToken()).toBeNull()
})

test('a session without its tokens is signed out', async () => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse())
  store.tokenResponse = null
  expect(await store.acquireOrRefreshToken()).toBeNull()
  expect(store.isAuthenticated()).toBe(false)
})

test('the permissions are those of the roles', () => {
  setUp({rolePermissions: {ADMIN: ['users.manage'], USER: ['other']}})
  expect(store.hasPermission('users.manage')).toBe(false)
  store.handleSuccessTokenResponseAcquisition(tokenResponse({roles: ['ROLE_ADMIN', 12]}))
  expect(store.hasPermission('users.manage')).toBe(true)
  expect(store.hasPermission('other')).toBe(false)
})

test('a token without roles nor name gives an empty account', () => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse({sub: undefined, roles: undefined}))
  expect(store.account).toEqual({name: '', roles: []})
  expect(store.hasPermission('users.manage')).toBe(false)
})

test('the logout forgets the tokens', async () => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse())
  localStorage.setItem('authState', 'state')
  await store.logout()
  expect(store.isAuthenticated()).toBe(false)
  expect(store.account).toBeNull()
  expect(localStorage.getItem('tokenResponse')).toBeNull()
  expect(localStorage.getItem('authState')).toBeNull()
})

test('the refresh token is revoked', async () => {
  const post = answer({})
  await store.revokeRefreshToken()
  expect(post).not.toHaveBeenCalled()
  store.handleSuccessTokenResponseAcquisition(tokenResponse())
  await store.revokeRefreshToken()
  expect(post.mock.calls[0][0]).toBe('http://auth/oauth2/revoke')
  expect(String(post.mock.calls[0][1])).toBe('client_id=portal&token=refresh-1&token_type_hint=refresh_token')
})

test('a failed revocation does not prevent the logout', async () => {
  vi.spyOn(axios, 'post').mockRejectedValue(new Error('offline'))
  store.handleSuccessTokenResponseAcquisition(tokenResponse())
  await expect(store.revokeRefreshToken()).resolves.toBeUndefined()
})

test('the end of session URL carries the id token', () => {
  expect(new URL(store.endSessionUrl()).searchParams.has('id_token_hint')).toBe(false)
  store.handleSuccessTokenResponseAcquisition(tokenResponse())
  const url = new URL(store.endSessionUrl())
  expect(url.origin + url.pathname).toBe('http://auth/connect/logout')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: 'portal', id_token_hint: 'id-1', post_logout_redirect_uri: 'http://portal',
  })
})

test('a missing prefix or portal URL is said', () => {
  setUp({authenticationServerPrefix: ''})
  expect(() => store.authenticationUrl('/users')).toThrow('Authentication server prefix is not configured')
  setUp({portalUrl: ''})
  expect(() => store.loginRedirectUrl()).toThrow('Portal URL is not configured')
  expect(() => store.endSessionUrl()).toThrow('Portal URL is not configured')
})

test.each([400, 401])('a refresh refused with %i signs the user out', async (status) => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse({exp: 1}))
  vi.spyOn(axios, 'post').mockRejectedValue({response: {status}})
  expect(await store.acquireOrRefreshToken()).toBeNull()
  expect(store.isAuthenticated()).toBe(false)
  expect(localStorage.getItem('tokenResponse')).toBeNull()
})

test.each([
  ['without the server', new Error('Network Error')],
  ['on an error of the server', {response: {status: 503}}],
])('a refresh that fails %s keeps the user signed in, and is tried again', async (_, failure) => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse({exp: 1}))
  const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(failure)
  await expect(store.acquireOrRefreshToken()).rejects.toBe(failure)
  expect(store.isAuthenticated()).toBe(true)
  const fresh = tokenResponse()
  post.mockResolvedValueOnce({data: fresh})
  expect(await store.acquireOrRefreshToken()).toBe(fresh.access_token)
})

test('two requests at once refresh the token once', async () => {
  store.handleSuccessTokenResponseAcquisition(tokenResponse({exp: 1}))
  const fresh = tokenResponse()
  const post = answer(fresh)
  expect(await Promise.all([store.acquireOrRefreshToken(), store.acquireOrRefreshToken()]))
    .toEqual([fresh.access_token, fresh.access_token])
  expect(post).toHaveBeenCalledTimes(1)
})
