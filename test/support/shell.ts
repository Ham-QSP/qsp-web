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

import {flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import {vi} from 'vitest'
import App from '@/App.vue'
import {useAuthentStore} from '@/stores/authent'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'
import {usePreferencesStore} from '@/stores/preferences'
import {mountApp, setWidth, useTestPinia} from './app'
import {tokenResponse} from './jwt'

export const COMPUTER = 1024
export const PHONE = 390

/**
 * A Pinia for the whole application: an administrator signed in, the console quiet, and nothing asked to the
 * servers at the start.
 */
export function useSignedInPinia(): Pinia {
  localStorage.clear()
  for (const name of ['log', 'debug'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  const pinia = useTestPinia({rolePermissions: {ADMIN: ['administrate']}})
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  vi.spyOn(useOnlineAgentsStore(), 'start').mockImplementation(() => {})
  vi.spyOn(useOnlineAgentsStore(), 'refresh').mockResolvedValue()
  vi.spyOn(usePreferencesStore(), 'start').mockResolvedValue()
  return pinia
}

/** Mounts the application in a window of this width. */
export async function openApp(pinia: Pinia, width = COMPUTER) {
  setWidth(width)
  return mountApp(App, {pinia})
}

export async function resize(width: number) {
  setWidth(width)
  await flushPromises()
}
