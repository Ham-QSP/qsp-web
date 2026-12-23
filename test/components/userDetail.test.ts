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
import {VCombobox, VSwitch} from 'vuetify/components'
import UserDetailSettings from '@/components/settings/admin/UserDetailSettings.vue'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {useUsersStore} from '@/stores/users'
import {button, field, mountApp, useTestPinia} from '../support/app'
import {tokenResponse} from '../support/jwt'

let pinia: Pinia
let users: ReturnType<typeof useUsersStore>
let stations: ReturnType<typeof useStationsStore>

const user = {
  id: 'u1', username: 'F4XYZ', email: 'f4@example.org', enabled: true, emailValidated: false,
  roles: ['USER', 'ADMIN'], passwordExpiration: '2027-06-01T00:00:00Z',
}

beforeEach(() => {
  localStorage.clear()
  for (const name of ['log', 'debug'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  pinia = useTestPinia()
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  users = useUsersStore()
  stations = useStationsStore()
  vi.spyOn(users, 'getUser').mockResolvedValue({...user} as never)
  vi.spyOn(users, 'getRoles').mockResolvedValue(['USER', 'ADMIN'])
  vi.spyOn(users, 'createUser').mockResolvedValue({...user, id: 'u9'} as never)
  vi.spyOn(users, 'updateUser').mockResolvedValue({...user, email: 'new@example.org'} as never)
  vi.spyOn(users, 'deleteUser').mockResolvedValue()
  vi.spyOn(stations, 'createStation').mockResolvedValue({} as never)
})

const open = (id = 'u1') => mountApp(UserDetailSettings, {pinia, props: {id}})
const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const saveDisabled = () => button('Save').element.disabled
const submit = async () => {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit'))
  await flushPromises()
}

async function fillNewUser() {
  await field('Username').setValue('f4xyz')
  await field('Email').setValue('f4@example.org')
  await field('Password').setValue('secret')
}

test('the station takes the username in capitals until it is edited', async () => {
  await open('new')
  await field('Username').setValue('f4xyz')
  expect(field('Main QRZ').element.value).toBe('F4XYZ')
  await field('Main QRZ').setValue('F4XYZ/P')
  await field('Username').setValue('f1abc')
  expect(field('Main QRZ').element.value).toBe('F4XYZ/P')
})

test('a new user gets their station', async () => {
  const {router} = await open('new')
  expect(saveDisabled()).toBe(true)
  await fillNewUser()
  await field('Station description').setValue('Shack')
  await submit()
  expect(users.createUser).toHaveBeenCalledWith({username: 'f4xyz', password: 'secret', email: 'f4@example.org', enabled: true})
  expect(stations.createStation).toHaveBeenCalledWith({
    mainQRZ: 'F4XYZ', description: 'Shack', grants: [{subject: 'F4XYZ', role: 'OWNER'}],
  })
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/admin/users/u9'))
})

test('without a station none is created', async () => {
  const {wrapper} = await open('new')
  await fillNewUser()
  wrapper.findAllComponents(VSwitch)[1].vm.$emit('update:modelValue', false)
  await flushPromises()
  expect(text()).not.toContain('Main QRZ')
  await submit()
  expect(users.createUser).toHaveBeenCalled()
  expect(stations.createStation).not.toHaveBeenCalled()
})

test('a station that fails does not lose the user', async () => {
  vi.mocked(stations.createStation).mockRejectedValue({response: {status: 409, data: {message: 'Taken'}}})
  const {wrapper, router} = await open('new')
  await fillNewUser()
  await submit()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/admin/users/u9'))
  await wrapper.setProps({id: 'u9'})
  await flushPromises()
  expect(text()).toContain('User created, but the station setup failed: Taken')
})

test.each([
  ['the email', async () => field('Email').setValue('new@example.org'), {email: 'new@example.org'}],
  ['enabled', async (w: Page) => w.findAllComponents(VSwitch)[0].vm.$emit('update:modelValue', false), {enabled: false}],
  ['the validation', async (w: Page) => w.findAllComponents(VSwitch)[1].vm.$emit('update:modelValue', true), {emailValidated: true}],
  ['the groups', async (w: Page) => w.findComponent(VCombobox).vm.$emit('update:modelValue', ['USER']), {roles: ['USER']}],
  ['the password', async () => field('New password').setValue('secret2'), {password: 'secret2'}],
])('a change of %s can be saved', async (_, change, patch) => {
  const {wrapper} = await open()
  expect(saveDisabled()).toBe(true)
  await change(wrapper)
  await flushPromises()
  expect(saveDisabled()).toBe(false)
  await submit()
  expect(users.updateUser).toHaveBeenCalledWith('u1', {
    email: user.email, enabled: true, emailValidated: false, roles: user.roles, password: null, ...patch,
  })
})
type Page = Awaited<ReturnType<typeof open>>['wrapper']

test('the groups in another order are not a change', async () => {
  const {wrapper} = await open()
  wrapper.findComponent(VCombobox).vm.$emit('update:modelValue', ['ADMIN', 'USER'])
  await flushPromises()
  expect(saveDisabled()).toBe(true)
})

test.each([
  ['an invalid email', 'Email', 'nope'],
  ['a password too long', 'New password', 'x'.repeat(101)],
])('%s cannot be saved', async (_, label, value) => {
  await open()
  await field(label).setValue(value)
  expect(saveDisabled()).toBe(true)
  await submit()
  expect(users.updateUser).not.toHaveBeenCalled()
})

test.each([
  [{detail: 'Email taken'}, 'Email taken'],
  [{message: 'Refused'}, 'Refused'],
  [{}, 'Request failed'],
])('a refused saving says %s', async (data, shown) => {
  vi.mocked(users.updateUser).mockRejectedValue({response: {data}})
  await open()
  await field('Email').setValue('new@example.org')
  await submit()
  expect(text()).toContain(shown)
})

async function confirmDeletion() {
  await button('Delete').trigger('click')
  await flushPromises()
  expect(users.deleteUser).not.toHaveBeenCalled()
  const confirm = [...document.body.querySelectorAll<HTMLButtonElement>('.v-overlay button')]
    .find((node) => node.textContent?.trim() === 'Delete')!
  confirm.click()
  await flushPromises()
}

test('deleting asks first and goes back to the list', async () => {
  const {router} = await open()
  await confirmDeletion()
  expect(users.deleteUser).toHaveBeenCalledWith('u1')
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/admin/users'))
})

test('a refused deletion is said', async () => {
  vi.mocked(users.deleteUser).mockRejectedValue({response: {data: {message: 'Last admin'}}})
  await open()
  await confirmDeletion()
  expect(text()).toContain('Last admin')
})

test('a user that is not there is said', async () => {
  vi.mocked(users.getUser).mockRejectedValue(new Error('404'))
  await open()
  expect(text()).toContain('User not found.')
})

test('a signed out user loads nothing', async () => {
  await useAuthentStore().logout()
  await open()
  expect(text()).toContain('Log in to manage the users.')
  expect(users.getUser).not.toHaveBeenCalled()
})

test('going to the new user page empties the form', async () => {
  const {wrapper} = await open()
  await wrapper.setProps({id: 'new'})
  await flushPromises()
  expect(field('Username').element.value).toBe('')
  expect(field('Email').element.value).toBe('')
  expect(text()).toContain('New user')
})
