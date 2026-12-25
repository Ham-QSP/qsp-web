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
import {openApp, useSignedInPinia} from '../support/shell'

test('the link to the home page shows the logo beside the name, the logo hidden from screen readers', async () => {
  const {pinia} = useSignedInPinia()
  await openApp(pinia, 360)
  const link = document.body.querySelector('.v-app-bar-title a')!
  expect(link.textContent!.trim()).toBe('QSP')
  expect(link.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
})
