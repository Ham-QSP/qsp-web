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
import {ConnectionState} from '@/components/agent/Signaling'
import ProfileSettings from '@/components/settings/profile/ProfileSettings.vue'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAuthentStore} from '@/stores/authent'
import {useUsersStore} from '@/stores/users'
import {button, mountApp} from '../support/app'
import {useSignedInPinia} from '../support/shell'

let pinia: Pinia
let steps: string[]

beforeEach(() => {
  pinia = useSignedInPinia()
  steps = []
  vi.spyOn(useUsersStore(), 'getCurrentUser').mockResolvedValue({email: 'f4xyz@example.org'} as never)
  vi.spyOn(useAgentConnectionStore(), 'disconnectFromAgent').mockImplementation(() => { steps.push('disconnect') })
  vi.spyOn(useAuthentStore(), 'logout').mockImplementation(async () => { steps.push('logout') })
})

async function logOut() {
  await mountApp(ProfileSettings, {pinia})
  await button('Log out').trigger('click')
  await flushPromises()
}

test('logging out leaves the radio first', async () => {
  useAgentConnectionStore().agentConnectionState.state = ConnectionState.CONNECTED
  await logOut()
  expect(steps).toEqual(['disconnect', 'logout'])
})

test('logging out without a radio only logs out', async () => {
  await logOut()
  expect(steps).toEqual(['logout'])
})
