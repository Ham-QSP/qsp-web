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
import {useAuthentStore} from '@/stores/authent'
import {useDisplayStore} from '@/stores/display'
import {useTestPinia} from '../support/app'

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  useTestPinia()
})

/** The store as the next visit creates it. */
function nextVisit() {
  useTestPinia()
  return useDisplayStore()
}

test('the menu is folded at the first visit', () => {
  expect(useDisplayStore().menuExpanded).toBe(false)
})

test('the choice is found again at the next visit', () => {
  useDisplayStore().setMenuExpanded(true)
  expect(nextVisit().menuExpanded).toBe(true)
  expect(JSON.parse(localStorage.getItem('qsp:display')!)).toEqual({version: 1, menuExpanded: true})
})

test('the choice survives a sign out', async () => {
  useDisplayStore().setMenuExpanded(true)
  await useAuthentStore().logout()
  expect(nextVisit().menuExpanded).toBe(true)
})

test.each(['{', 'null', '{"version":1,"menuExpanded":"yes"}'])('unreadable settings give the defaults: %s', (stored) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  localStorage.setItem('qsp:display', stored)
  expect(useDisplayStore().menuExpanded).toBe(false)
})

test('a storage that refuses does not break the menu', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const refuse = () => {
    throw new Error('refused')
  }
  // The whole storage is replaced: happy-dom binds the methods at their first use, past a spy on Storage.prototype
  const storage = {getItem: vi.fn(refuse), setItem: vi.fn(refuse)}
  vi.stubGlobal('localStorage', storage)
  const store = useDisplayStore()
  store.setMenuExpanded(true)
  expect(store.menuExpanded).toBe(true)
  expect(storage.getItem).toHaveBeenCalled()
  expect(storage.setItem).toHaveBeenCalled()
  expect(warn).toHaveBeenCalledTimes(2)
})
