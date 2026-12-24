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

import {expect, test} from 'vitest'
import {isActiveEntry, mainMenu} from '../src/navigation/mainMenu.ts'

const user = (authenticated: boolean, permissions: string[] = []) => ({
  isAuthenticated: () => authenticated,
  hasPermission: (permission: string) => permissions.includes(permission),
})
const titles = (...args: Parameters<typeof user>) => mainMenu(user(...args)).map((entry) => entry.title)

test('a signed out visitor has no entry', () => expect(titles(false)).toEqual([]))
test('Admin needs its permission', () => {
  expect(titles(true)).toEqual(['Rig', 'Stations'])
  expect(titles(true, ['administrate'])).toEqual(['Rig', 'Stations', 'Admin'])
})
test('an entry is active on its page and the pages below, not on a page with the same start', () => {
  const stations = mainMenu(user(true))[1]
  expect(isActiveEntry(stations, '/settings/station')).toBe(true)
  expect(isActiveEntry(stations, '/settings/station/s1/agents')).toBe(true)
  expect(isActiveEntry(stations, '/settings/stations-other')).toBe(false)
})
