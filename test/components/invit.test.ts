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
import {flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import Invit from '@/pages/invit.vue'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {button, mountApp, useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

let pinia: Pinia
let authent: ReturnType<typeof useAuthentStore>
let stations: ReturnType<typeof useStationsStore>

const detail = {
  id: 'i1', kind: 'EMAIL' as const, role: 'MEMBER' as const, stationQrz: 'F4XYZ', stationDescription: 'Shack',
  createdBy: 'F1ABC', expiresAt: '2027-01-01T00:00:00Z',
}
const refused = (status: number) => ({response: {status}})

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  for (const name of ['log', 'debug'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  window.history.replaceState({}, '', '/invit?code=code-1')
  pinia = useTestPinia()
  authent = useAuthentStore()
  stations = useStationsStore()
  vi.spyOn(authent, 'whenReady').mockResolvedValue()
  vi.spyOn(authent, 'login').mockResolvedValue()
  vi.spyOn(stations, 'previewInvitation').mockResolvedValue({stationQrz: 'F4XYZ', createdBy: 'F1ABC'})
  vi.spyOn(stations, 'lookupInvitation').mockResolvedValue({...detail})
})

const signIn = () => authent.handleSuccessTokenResponseAcquisition(tokenResponse())
const open = () => mountApp(Invit, {pinia})
const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const stored = () => sessionStorage.length

async function press(label: string) {
  await button(label).trigger('click')
  await flushPromises()
}

test('signed out, the page says who invites to which station', async () => {
  await open()
  expect(text()).toContain('F1ABC invites you to join the station F4XYZ. Sign in, or sign up, to accept it.')
  expect(stations.lookupInvitation).not.toHaveBeenCalled()
})

test('a preview that fails keeps the generic text and the sign in', async () => {
  vi.mocked(stations.previewInvitation).mockRejectedValue(refused(500))
  await open()
  expect(text()).toContain('You have been invited to join a station.')
  await press('Sign in')
  expect(authent.login).toHaveBeenCalledWith()
})

test.each(['previewInvitation', 'lookupInvitation'] as const)('a code %s does not know is said, and forgotten', async (call) => {
  if (call === 'lookupInvitation') signIn()
  vi.mocked(stations[call]).mockRejectedValue(refused(404))
  await open()
  expect(text()).toContain('This invitation is no longer valid.')
  expect(stored()).toBe(0)
})

test('signing up carries the code of the invitation', async () => {
  await open()
  await press('Sign up')
  expect(authent.login).toHaveBeenCalledWith('create', 'code-1')
})

test('signing in loads the invitation', async () => {
  await open()
  signIn()
  await flushPromises()
  expect(text()).toContain('F1ABC invites you to join the station F4XYZ (Shack) as a member.')
  expect(stations.lookupInvitation).toHaveBeenCalledWith('code-1')
})

test('the current role and an owner invitation are said', async () => {
  signIn()
  vi.mocked(stations.lookupInvitation).mockResolvedValue({...detail, role: 'OWNER', currentRole: 'MEMBER'})
  await open()
  expect(text()).toContain('as an owner.')
  expect(text()).toContain('You are already a member of this station.')
})

test('an invitation that cannot be loaded is said', async () => {
  signIn()
  vi.mocked(stations.lookupInvitation).mockRejectedValue(refused(500))
  await open()
  expect(text()).toContain('Unable to load the invitation, try again later')
})

test('accepting opens the station and forgets the code', async () => {
  signIn()
  vi.spyOn(stations, 'acceptInvitation').mockResolvedValue({id: 's1'} as never)
  const {router} = await open()
  await press('Accept')
  expect(stations.acceptInvitation).toHaveBeenCalledWith('code-1')
  expect(router.currentRoute.value.path).toBe('/settings/station/s1')
  expect(stored()).toBe(0)
})

test('declining goes home', async () => {
  signIn()
  vi.spyOn(stations, 'declineInvitation').mockResolvedValue()
  const {router} = await open()
  await press('Decline')
  expect(stations.declineInvitation).toHaveBeenCalledWith('code-1')
  expect(router.currentRoute.value.path).toBe('/')
  expect(stored()).toBe(0)
})

test.each([
  ['Accept', 'acceptInvitation', 404, 'This invitation is no longer valid.'],
  ['Accept', 'acceptInvitation', 409, 'This invitation was already accepted, or the station has no place left.'],
  ['Accept', 'acceptInvitation', 500, 'Unable to accept the invitation, try again later'],
  ['Decline', 'declineInvitation', 404, 'This invitation is no longer valid.'],
  ['Decline', 'declineInvitation', 500, 'Unable to decline the invitation, try again later'],
] as const)('%s refused with %s %i is said', async (label, call, status, message) => {
  signIn()
  vi.spyOn(stations, call).mockRejectedValue(refused(status))
  const {router} = await open()
  await press(label)
  expect(text()).toContain(message)
  expect(router.currentRoute.value.path).toBe('/start')
  if (status !== 404) expect(button(label).element.disabled).toBe(false)
})

test('without a code the page says so', async () => {
  window.history.replaceState({}, '', '/invit')
  await open()
  expect(text()).toContain('No invitation code. Open the link you received.')
})

test('a transmitter invitation is said', async () => {
  signIn()
  vi.mocked(stations.lookupInvitation).mockResolvedValue({...detail, role: 'TRANSMITTER', currentRole: 'TRANSMITTER'})
  await open()
  expect(text()).toContain('as a transmitter.')
  expect(text()).toContain('You are already a transmitter of this station.')
})
