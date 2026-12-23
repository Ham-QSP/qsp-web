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

import {createApp} from 'vue'
import {createPinia, type Pinia, setActivePinia} from 'pinia'
import type {AppConfig} from '@/AppConfig'

export const TEST_CONFIG: AppConfig = {
  signalingServerPrefix: 'http://signaling',
  authenticationServerPrefix: 'http://auth',
  portalUrl: 'http://portal',
}

/** A new active Pinia whose stores see the configuration, as main.ts gives it to them. */
export function useTestPinia(config: Partial<AppConfig> = {}): Pinia {
  const pinia = createPinia()
  pinia.use(() => ({config: {...TEST_CONFIG, ...config}}))
  // Pinia applies its plugins only once installed on an application
  createApp({}).use(pinia)
  setActivePinia(pinia)
  return pinia
}
