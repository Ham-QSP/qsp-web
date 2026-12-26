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
import {VCard, VSelect} from 'vuetify/components'
import InvitationWizard from '@/components/settings/station/InvitationWizard.vue'
import {useStationsStore} from '@/stores/stations'
import {button, element, field, mountApp, useTestPinia} from '../support/app'

let pinia: Pinia
let stations: ReturnType<typeof useStationsStore>
let clipboard: ReturnType<typeof vi.fn>

const url = 'http://portal/invit?code=abc'

beforeEach(() => {
  clipboard = vi.fn().mockResolvedValue(undefined)
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(clipboard as never)
  pinia = useTestPinia()
  stations = useStationsStore()
  vi.spyOn(stations, 'getInvitationLimits').mockResolvedValue({maxValidity: 'PT720H', maxUses: 10, emailValidity: 'PT168H'})
  vi.spyOn(stations, 'createInvitation').mockImplementation(async (_, request) =>
    ({id: 'i1', kind: request.kind, url: request.kind === 'LINK' ? url : undefined}) as never)
})

async function open() {
  const {wrapper} = await mountApp(InvitationWizard, {pinia, props: {stationId: 's1', modelValue: false}})
  await wrapper.setProps({modelValue: true})
  await flushPromises()
  return wrapper
}

const text = () => document.body.textContent!.replace(/\s+/g, ' ')
const closed = (wrapper: Awaited<ReturnType<typeof open>>) => wrapper.emitted('update:modelValue')?.at(-1)?.[0] === false

async function press(label: string) {
  await button(label).trigger('click')
  await flushPromises()
}

async function choose(title: string) {
  await element('.v-card-title', title).trigger('click')
  await flushPromises()
}

test('an email invitation is sent and closes the dialog', async () => {
  const wrapper = await open()
  await choose('Invitation by email')
  await field('Callsign').setValue(' F5NEW ')
  await field('Email').setValue(' f5@example.org ')
  await press('Invite')
  expect(stations.createInvitation).toHaveBeenCalledWith('s1', {kind: 'EMAIL', callsign: 'F5NEW', email: 'f5@example.org', role: 'MEMBER'})
  expect(wrapper.emitted('created')).toHaveLength(1)
  expect(closed(wrapper)).toBe(true)
})

test('a link is created, shown and copied', async () => {
  const wrapper = await open()
  await choose('Invitation by link')
  expect(text()).toContain('Up to 30 days')
  expect(text()).toContain('Up to 10 users')
  await field('Validity (days)').setValue('2')
  await field('Maximum users').setValue('3')
  await press('Create link')
  expect(stations.createInvitation).toHaveBeenCalledWith('s1', {kind: 'LINK', validity: 'PT48H', maxUses: 3, role: 'MEMBER'})
  expect(field('Invitation link').element.value).toBe(url)
  await press('Copy')
  expect(clipboard).toHaveBeenCalledWith(url)
  expect(button('Copied')).toBeDefined()
  await press('Close')
  expect(closed(wrapper)).toBe(true)
})

test('a refused copy says to do it by hand', async () => {
  clipboard.mockRejectedValue(new Error('denied'))
  await open()
  await choose('Invitation by link')
  await press('Create link')
  await press('Copy')
  expect(text()).toContain('Unable to copy the link: select it and copy it by hand')
})

test.each([
  ['Invitation by email', 'Email', 'nope', 'Invite'],
  ['Invitation by link', 'Validity (days)', '31', 'Create link'],
])('%s cannot be sent while %s is %s', async (kind, label, value, send) => {
  await open()
  await choose(kind)
  await field(label).setValue(value)
  expect(button(send).element.disabled).toBe(true)
  await document.body.querySelector('form')!.dispatchEvent(new Event('submit'))
  expect(stations.createInvitation).not.toHaveBeenCalled()
})

test('a refused creation is said', async () => {
  vi.mocked(stations.createInvitation).mockRejectedValue({response: {status: 409, data: {message: 'Already a member'}}})
  await open()
  await choose('Invitation by link')
  await press('Create link')
  expect(text()).toContain('Already a member')
  expect(button('Create link')).toBeDefined()
})

test('without the limits no kind can be chosen, and the error is shown', async () => {
  vi.mocked(stations.getInvitationLimits).mockRejectedValue({response: {status: 500, data: {message: 'Server down'}}})
  const wrapper = await open()
  expect(text()).toContain('Unable to load the limits: Server down')
  const kinds = wrapper.findAllComponents(VCard).filter((card) => card.props('title')?.startsWith('Invitation by'))
  expect(kinds.map((card) => card.props('disabled'))).toEqual([true, true])
})

test('back and reopening start again from the first step', async () => {
  const wrapper = await open()
  await choose('Invitation by link')
  await press('Back')
  expect(text()).toContain('Sends a link to a person')
  await choose('Invitation by link')
  await press('Cancel')
  await wrapper.setProps({modelValue: false})
  await wrapper.setProps({modelValue: true})
  await flushPromises()
  expect(text()).toContain('Sends a link to a person')
})

test('an invitation can give any of the three roles', async () => {
  const wrapper = await open()
  await choose('Invitation by link')
  const select = wrapper.findComponent(VSelect)
  expect((select.props('items') as {title: string}[]).map((item) => item.title)).toEqual(['Owner', 'Transmitter', 'Member'])
  select.vm.$emit('update:modelValue', 'TRANSMITTER')
  await flushPromises()
  await press('Create link')
  expect(stations.createInvitation).toHaveBeenCalledWith('s1', expect.objectContaining({kind: 'LINK', role: 'TRANSMITTER'}))
})
