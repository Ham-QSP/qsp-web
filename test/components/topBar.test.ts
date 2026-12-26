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

import {beforeEach, describe, expect, test, vi} from 'vitest'
import {DOMWrapper, flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import {ConnectionState} from '@/components/agent/Signaling'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useAgentControlStore} from '@/stores/agentControl'
import {useAuthentStore} from '@/stores/authent'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'
import {useTransmitStore} from '@/stores/transmit'
import {button} from '../support/app'
import {tokenResponse} from '../support/jwt'
import {COMPUTER, openApp, PHONE, resize, useSignedInPinia} from '../support/shell'

let pinia: Pinia

beforeEach(() => {
  pinia = useSignedInPinia()
  vi.spyOn(useAgentConnectionStore(), 'getQspServerInfo')
    .mockResolvedValue({serverName: 'Test server', type: '', version: '', description: ''})
})

const open = (width = COMPUTER) => openApp(pinia, width)

const bar = () => document.body.querySelector<HTMLElement>('.v-app-bar')!
const radioButton = () => bar().querySelector<HTMLButtonElement>('button[aria-label^="Radio:"]')
const accountButton = () => bar().querySelector<HTMLButtonElement>('button[aria-label^="Account:"]')
const dividers = () => bar().querySelectorAll('.v-divider').length
const icons = (node: Element) => [...node.querySelectorAll('.v-icon')]

function connect(name = 'Shack') {
  const {agentConnectionState} = useAgentConnectionStore()
  agentConnectionState.agent = {id: 'a1', name, description: null, version: null, type: null}
  agentConnectionState.state = ConnectionState.CONNECTED
}

test('on a phone the radio and the account are icons with a name for screen readers', async () => {
  await open(PHONE)
  expect(radioButton()!.getAttribute('aria-label')).toBe('Radio: not connected')
  expect(accountButton()!.getAttribute('aria-label')).toBe('Account: F4XYZ')
  expect(radioButton()!.textContent?.trim()).toBe('')
  expect(accountButton()!.textContent?.trim()).toBe('')
  expect(radioButton()!.querySelector('.mdi-radio-off')).not.toBeNull()
  expect(accountButton()!.querySelector('.mdi-account-circle')).not.toBeNull()
})

test('the icon of the radio tells that it is connected', async () => {
  connect()
  await open(PHONE)
  expect(radioButton()!.getAttribute('aria-label')).toBe('Radio: Shack')
  const icon = radioButton()!.querySelector('.mdi-radio')!
  expect(icon.classList).toContain('text-primary')
  expect(radioButton()!.querySelector('.mdi-radio-off')).toBeNull()
})

test('on a computer they show their names', async () => {
  await open()
  expect(radioButton()!.textContent?.trim()).toBe('Not Connected')
  expect(accountButton()!.textContent?.trim()).toBe('F4XYZ')
})

test('long names are cut', async () => {
  connect('A very long name of a station that does not fit in the bar')
  await open()
  for (const target of [radioButton()!, accountButton()!]) {
    const name = target.querySelector<HTMLElement>('.text-truncate')!
    expect(name.textContent?.trim()).not.toBe('')
    expect(name.style.maxWidth).toBe('180px')
  }
})

test('the audio problem shows on a phone too', async () => {
  connect()
  useAgentControlStore().subsystems.audioErrorMessage = 'No device'
  await open(PHONE)
  const warning = radioButton()!.querySelector('[aria-label^="Audio unavailable"]')!
  expect(warning).not.toBeNull()
  // The name of the button hides what it holds from screen readers: the warning is its description
  expect(radioButton()!.getAttribute('aria-describedby')).toBe(warning.id)
  expect(warning.id).not.toBe('')
  expect(icons(radioButton()!)).toHaveLength(2)
})

test('the element of the sound survives a resize and a sign out', async () => {
  await open()
  const tracks = document.getElementById('remoteTracks')
  expect(tracks).not.toBeNull()
  await resize(PHONE)
  expect(document.getElementById('remoteTracks')).toBe(tracks)
  await useAuthentStore().logout()
  await flushPromises()
  expect(useAuthentStore().account).toBeNull()
  expect(document.getElementById('remoteTracks')).toBe(tracks)
})

test('signed out, the radio button is there only while connected', async () => {
  await useAuthentStore().logout()
  await open()
  expect(radioButton()).toBeNull()
  // One between the docs and the sign in buttons, none for the absent radio button
  expect(dividers()).toBe(1)
  connect()
  await flushPromises()
  expect(radioButton()!.disabled).toBe(false)
  expect(dividers()).toBe(2)
})

test('signed out, opening the radio menu asks nothing to the server', async () => {
  await useAuthentStore().logout()
  connect()
  await open()
  await new DOMWrapper(radioButton()!).trigger('click')
  await flushPromises()
  expect(button('Disconnect').exists()).toBe(true)
  expect(useOnlineAgentsStore().refresh).not.toHaveBeenCalled()
})

test('the radio menu left open does not come back open with the button', async () => {
  await open()
  await new DOMWrapper(radioButton()!).trigger('click')
  await flushPromises()
  const expanded = () => radioButton()!.getAttribute('aria-expanded')
  expect(expanded()).toBe('true')
  await useAuthentStore().logout()
  await flushPromises()
  expect(radioButton()).toBeNull()
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  await flushPromises()
  expect(expanded()).toBe('false')
})

test('the bar has no dividers on a phone', async () => {
  await open(PHONE)
  expect(dividers()).toBe(0)
  await resize(COMPUTER)
  expect(dividers()).toBe(1)
})

test('the sign up and sign in buttons have no icon on a phone', async () => {
  await useAuthentStore().logout()
  await open(PHONE)
  expect(icons(button('Sign up').element)).toHaveLength(0)
  expect(icons(button('Sign in').element)).toHaveLength(0)
  await resize(COMPUTER)
  expect(icons(button('Sign up').element)).toHaveLength(1)
  expect(icons(button('Sign in').element)).toHaveLength(1)
})

test('the account menu keeps only what belongs to the account', async () => {
  await open()
  await new DOMWrapper(accountButton()!).trigger('click')
  await flushPromises()
  const card = document.body.querySelector('.v-overlay .v-card')!
  const actions = [...card.querySelectorAll('.v-btn')].map((node) => node.textContent?.trim())
  expect(actions).toEqual(['Profile', 'Preferences', 'Close', 'Log out'])
  expect(card.textContent).not.toContain('Stations')
  expect(card.textContent).not.toContain('Admin')
})

describe('the connection and the user', () => {
  const signIn = (sub: string) => useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse({sub}))

  beforeEach(() => {
    vi.spyOn(useAgentConnectionStore(), 'disconnectFromAgent')
    vi.spyOn(useTransmitStore(), 'silence')
  })

  test('a lost session stops the transmission and keeps the connection', async () => {
    connect()
    await open()
    expect(useTransmitStore().silence).not.toHaveBeenCalled()
    await useAuthentStore().logout()
    await flushPromises()
    expect(useTransmitStore().silence).toHaveBeenCalledOnce()
    expect(useAgentConnectionStore().disconnectFromAgent).not.toHaveBeenCalled()
    expect(useAgentConnectionStore().agentConnectionState.state).toBe(ConnectionState.CONNECTED)
  })

  test('the same user signed in again keeps the connection', async () => {
    connect()
    await open()
    await useAuthentStore().logout()
    await flushPromises()
    signIn('F4XYZ')
    await flushPromises()
    expect(useAgentConnectionStore().disconnectFromAgent).not.toHaveBeenCalled()
  })

  test.each([true, false])('another user does not get the connection of the first one (signed out in between: %s)', async (out) => {
    connect()
    await open()
    if (out) {
      await useAuthentStore().logout()
      await flushPromises()
    }
    signIn('F1ABC')
    await flushPromises()
    expect(useAgentConnectionStore().disconnectFromAgent).toHaveBeenCalledOnce()
    expect(useAgentConnectionStore().agentConnectionState.state).toBe(ConnectionState.NOT_CONNECTED)
  })

  test('without a connection, there is nothing to close for another user', async () => {
    await open()
    signIn('F1ABC')
    await flushPromises()
    expect(useAgentConnectionStore().disconnectFromAgent).not.toHaveBeenCalled()
  })
})
