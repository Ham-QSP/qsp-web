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
import TransmitControlMenu from '@/components/rig/TransmitControlMenu.vue'
import {mountApp, useTestPinia} from '../support/app'

// The IC-7300, as Hamlib describes it: the power starts at 5 %, though the rig itself goes down to 0 %
const power = {min: 0.05, max: 1, step: 1 / 255}

async function shownLevel(control: 'pwr' | 'cmp', level: typeof power, value: number | undefined) {
  await mountApp(TransmitControlMenu, {
    pinia: useTestPinia(),
    props: {control, level, value, switchable: false, active: false, tunable: false, onTheAir: false},
  })
  const text = document.querySelector('.level-value')?.textContent
  document.body.innerHTML = ''
  return text
}

test('the power is the one the rig shows, whatever the lowest value of its range', async () => {
  expect(await shownLevel('pwr', power, 0.1)).toBe('10 %')
  expect(await shownLevel('pwr', power, 0.5)).toBe('50 %')
  expect(await shownLevel('pwr', power, 1)).toBe('100 %')
})

test('a power below the range of the rig is not negative', async () => {
  expect(await shownLevel('pwr', power, 0)).toBe('0 %')
})

test('the compressor is shown within its range, and never below 0 %', async () => {
  const compressor = {min: 2, max: 12, step: 1}
  expect(await shownLevel('cmp', compressor, 7)).toBe('50 %')
  expect(await shownLevel('cmp', compressor, 0)).toBe('0 %')
})
