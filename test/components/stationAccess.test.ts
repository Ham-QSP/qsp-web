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
import {type Ref, ref} from 'vue'
import {DOMWrapper, flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import {VSelect} from 'vuetify/components'
import Access from '@/components/settings/station/StationAccessSettings.vue'
import InvitationWizard from '@/components/settings/station/InvitationWizard.vue'
import {type Station, stationKey} from '@/components/settings/station/Station'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {useUsersStore} from '@/stores/users'
import {button, element, field, mountApp, useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

let pinia: Pinia
let stations: ReturnType<typeof useStationsStore>
let users: ReturnType<typeof useUsersStore>
let station: Ref<Station>

const owner = {id: 'g1', subject: 'F4XYZ', role: 'OWNER' as const}
const member = {id: 'g2', subject: 'F1ABC', role: 'MEMBER' as const}
const link = {
  id: 'i1', kind: 'LINK' as const, role: 'MEMBER' as const, maxUses: 5, uses: 1, createdBy: 'F4XYZ',
  createdAt: '2026-12-22T10:00:00Z', expiresAt: '2026-12-29T10:00:00Z', url: 'http://portal/invit?code=abc',
}
const refused = (status: number, message?: string) => ({response: {status, data: message ? {message} : {}}})

let clipboard: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  for (const name of ['log', 'debug'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  clipboard = vi.fn().mockResolvedValue(undefined)
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(clipboard as never)
  pinia = useTestPinia()
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  stations = useStationsStore()
  users = useUsersStore()
  station = ref({id: 's1', role: 'OWNER'} as Station)
  vi.spyOn(stations, 'getStationGrants').mockResolvedValue([owner, member])
  vi.spyOn(stations, 'getInvitations').mockResolvedValue([])
})

const open = () => mountApp(Access, {pinia, props: {stationId: 's1'}, provide: {[stationKey as symbol]: station}})
const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const removeButtons = () => [...document.body.querySelectorAll<HTMLButtonElement>('button.text-error')]
  .filter((node) => node.querySelector('.mdi-delete'))

async function press(target: DOMWrapper<Element>) {
  await target.trigger('click')
  await flushPromises()
}

test('the last owner can be neither demoted nor removed', async () => {
  const {wrapper} = await open()
  expect(removeButtons().map((node) => node.disabled)).toEqual([true, false])
  expect(wrapper.findAllComponents(VSelect).map((select) => select.props('disabled'))).toEqual([true, false])
})

test('with two owners each of them can be removed', async () => {
  vi.mocked(stations.getStationGrants).mockResolvedValue([owner, {...member, role: 'OWNER'}])
  await open()
  expect(removeButtons().map((node) => node.disabled)).toEqual([false, false])
})

test('a member sees the roles but no action, and the invitations are not asked', async () => {
  station.value = {id: 's1', role: 'MEMBER'} as Station
  await open()
  expect(text()).toContain('F1ABC')
  expect(text()).toContain('Owner')
  expect(removeButtons()).toHaveLength(0)
  expect(text()).not.toContain('Add user')
  expect(stations.getInvitations).not.toHaveBeenCalled()
})

test('changing a role sends it', async () => {
  const update = vi.spyOn(stations, 'updateStationGrant').mockResolvedValue({...member, role: 'OWNER'})
  const {wrapper} = await open()
  const select = wrapper.findAllComponents(VSelect)[1]
  select.vm.$emit('update:modelValue', 'MEMBER')
  expect(update).not.toHaveBeenCalled()
  select.vm.$emit('update:modelValue', 'OWNER')
  await flushPromises()
  expect(update).toHaveBeenCalledWith('s1', 'g2', {subject: 'F1ABC', role: 'OWNER'})
  expect(removeButtons().map((node) => node.disabled)).toEqual([false, false])
})

test('an owner who demotes themself loses the actions', async () => {
  vi.mocked(stations.getStationGrants).mockResolvedValue([owner, {...member, role: 'OWNER'}])
  vi.spyOn(stations, 'updateStationGrant').mockResolvedValue({...owner, role: 'MEMBER'})
  const {wrapper} = await open()
  wrapper.findAllComponents(VSelect)[0].vm.$emit('update:modelValue', 'MEMBER')
  await flushPromises()
  expect(station.value.role).toBe('MEMBER')
  expect(removeButtons()).toHaveLength(0)
})

test('removing asks first', async () => {
  const remove = vi.spyOn(stations, 'deleteStationGrant').mockResolvedValue()
  await open()
  await press(new DOMWrapper(removeButtons()[1]))
  expect(text()).toContain('Remove the access of F1ABC to this station?')
  expect(remove).not.toHaveBeenCalled()
  await press(button('Remove'))
  expect(remove).toHaveBeenCalledWith('s1', 'g2')
  expect(removeButtons()).toHaveLength(1)
})

test.each([
  ['removal', async () => {
    vi.spyOn(stations, 'deleteStationGrant').mockRejectedValue(refused(409, 'Not possible'))
    await press(new DOMWrapper(removeButtons()[1]))
    await press(button('Remove'))
  }],
  ['role change', async (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) => {
    vi.spyOn(stations, 'updateStationGrant').mockRejectedValue(refused(409, 'Not possible'))
    wrapper.findAllComponents(VSelect)[1].vm.$emit('update:modelValue', 'OWNER')
    await flushPromises()
  }],
])('a refused %s is said and changes nothing', async (_, act) => {
  const {wrapper} = await open()
  await act(wrapper)
  expect(text()).toContain('Not possible')
  expect(removeButtons()).toHaveLength(2)
})

test('grants that cannot be loaded are said', async () => {
  vi.mocked(stations.getStationGrants).mockRejectedValue(refused(500, 'Server down'))
  await open()
  expect(text()).toContain('Server down')
  expect(text()).not.toContain('No access granted')
})

test('a station without any grant says so', async () => {
  vi.mocked(stations.getStationGrants).mockResolvedValue([])
  await open()
  expect(text()).toContain('No access granted')
})

async function searchFor(email: string) {
  await press(button('Add user'))
  await field('Email').setValue(email)
  await element('.v-card form', document.body.querySelector('.v-card form')!.textContent!.trim()).trigger('submit')
  await flushPromises()
}

test('a single user found is selected, and added', async () => {
  vi.spyOn(users, 'searchUsers').mockResolvedValue([{id: 'u3', username: 'F5NEW', email: 'f5@example.org'}])
  const create = vi.spyOn(stations, 'createStationGrant').mockResolvedValue({id: 'g3', subject: 'F5NEW', role: 'MEMBER'})
  await open()
  await searchFor(' f5@example.org ')
  expect(users.searchUsers).toHaveBeenCalledWith('f5@example.org')
  await press(button('Add'))
  expect(create).toHaveBeenCalledWith('s1', {subject: 'F5NEW', role: 'MEMBER'})
  expect(removeButtons()).toHaveLength(3)
})

test('a user who already has access cannot be added', async () => {
  vi.spyOn(users, 'searchUsers').mockResolvedValue([{id: 'u2', username: 'F1ABC', email: 'f1@example.org'}])
  await open()
  await searchFor('f1@example.org')
  expect(text()).toContain('f1@example.org — already has access')
  expect(button('Add').element.disabled).toBe(true)
})

test('a search that finds nobody says so, until the email changes', async () => {
  vi.spyOn(users, 'searchUsers').mockResolvedValue([])
  await open()
  await searchFor('no@example.org')
  expect(text()).toContain('No user found with this email.')
  await field('Email').setValue('other@example.org')
  expect(text()).not.toContain('No user found with this email.')
})

test.each([
  [403, undefined, 'You are not allowed to search users'],
  [500, 'Broken', 'Broken'],
  [500, undefined, 'Search failed'],
])('a search refused with %i (%s) says %s', async (status, message, shown) => {
  vi.spyOn(users, 'searchUsers').mockRejectedValue(refused(status, message))
  await open()
  await searchFor('f5@example.org')
  expect(text()).toContain(shown)
})

test('nothing is searched for an invalid email', async () => {
  const search = vi.spyOn(users, 'searchUsers')
  await open()
  await searchFor('nope')
  expect(search).not.toHaveBeenCalled()
})

test('a refused addition keeps the dialog and says why', async () => {
  vi.spyOn(users, 'searchUsers').mockResolvedValue([{id: 'u3', username: 'F5NEW', email: 'f5@example.org'}])
  vi.spyOn(stations, 'createStationGrant').mockRejectedValue(refused(409, 'No place left'))
  await open()
  await searchFor('f5@example.org')
  await press(button('Add'))
  expect(text()).toContain('No place left')
  expect(button('Add')).toBeDefined()
})

test('the invitations are listed, and their link copied', async () => {
  vi.mocked(stations.getInvitations).mockResolvedValue([link])
  await open()
  expect(text()).toContain('1 / 5 used')
  expect(text()).toContain('By link · Member · expires')
  await press(button('Copy link'))
  expect(clipboard).toHaveBeenCalledWith(link.url)
  expect(button('Copied')).toBeDefined()
})

test('a refused copy is said', async () => {
  vi.mocked(stations.getInvitations).mockResolvedValue([link])
  clipboard.mockRejectedValue(new Error('denied'))
  await open()
  await press(button('Copy link'))
  expect(text()).toContain('Unable to copy the link')
})

test('a revoked invitation leaves the list, and the block goes with the last one', async () => {
  vi.mocked(stations.getInvitations).mockResolvedValue([link])
  const revoke = vi.spyOn(stations, 'revokeInvitation').mockResolvedValue()
  await open()
  await press(button('Revoke'))
  expect(revoke).toHaveBeenCalledWith('s1', 'i1')
  expect(text()).not.toContain('Invitations')
})

test('a refused revocation is said', async () => {
  vi.mocked(stations.getInvitations).mockResolvedValue([link])
  vi.spyOn(stations, 'revokeInvitation').mockRejectedValue(refused(500, 'Try later'))
  await open()
  await press(button('Revoke'))
  expect(text()).toContain('Try later')
  expect(button('Revoke')).toBeDefined()
})

test('the list follows an invitation just created', async () => {
  const {wrapper} = await open()
  expect(text()).not.toContain('Invitations')
  vi.mocked(stations.getInvitations).mockResolvedValue([link])
  wrapper.findComponent(InvitationWizard).vm.$emit('created', link)
  await flushPromises()
  expect(text()).toContain('Invitations')
})

test('becoming an owner loads the invitations', async () => {
  station.value = {id: 's1', role: 'MEMBER'} as Station
  await open()
  station.value = {id: 's1', role: 'OWNER'} as Station
  await flushPromises()
  expect(stations.getInvitations).toHaveBeenCalledWith('s1')
})

test('another station is loaded anew', async () => {
  const {wrapper} = await open()
  await wrapper.setProps({stationId: 's2'})
  await flushPromises()
  expect(stations.getStationGrants).toHaveBeenLastCalledWith('s2')
})

test('the three roles are offered for a grant and for a new user', async () => {
  const {wrapper} = await open()
  const titles = (select: { props: (name: string) => unknown }) => (select.props('items') as {title: string}[]).map((item) => item.title)
  const selects = wrapper.findAllComponents(VSelect)
  expect(selects.map(titles)).toEqual(selects.map(() => ['Owner', 'Transmitter', 'Member']))
})

test('a transmitter is shown as such', async () => {
  vi.mocked(stations.getStationGrants).mockResolvedValue([owner, {...member, role: 'TRANSMITTER'}])
  station.value = {id: 's1', role: 'MEMBER'} as Station
  await open()
  expect(text()).toContain('Transmitter')
})

test('an invitation for a transmitter says so', async () => {
  vi.mocked(stations.getInvitations).mockResolvedValue([{...link, role: 'TRANSMITTER'}])
  await open()
  expect(text()).toContain('By link · Transmitter · expires')
})
