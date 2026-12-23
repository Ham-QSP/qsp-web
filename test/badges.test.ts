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

import {beforeEach, expect, test} from 'vitest'
import {drawFilterBadge} from '@/rig/filterBadge'
import {drawReceiverBadge, type ReceiverBadgeStyle} from '@/rig/receiverBadge'
import {installPath2D, recordingContext} from './support/canvas'

const layout = {left: 10, top: 20, width: 34, height: 22}
const style: ReceiverBadgeStyle = {
  text: 'NR', active: true, ratio: null, pressed: false, color: 'blue', activeTextColor: 'white', fontFamily: 'mono',
}

beforeEach(installPath2D)

function badge(patch: Partial<ReceiverBadgeStyle> = {}) {
  const {context, calls} = recordingContext()
  drawReceiverBadge(context, layout, {...style, ...patch})
  const named = (name: string) => calls.filter((call) => call.name === name)
  return {named, text: named('fillText')[0]}
}

test('an active badge is filled, an inactive one is outlined', () => {
  const active = badge()
  expect(active.named('fill')).toHaveLength(1)
  expect(active.named('stroke')).toHaveLength(0)
  expect(active.text).toMatchObject({args: ['NR', 27, 31], fillStyle: 'white'})
  const inactive = badge({active: false})
  expect(inactive.named('fill')).toHaveLength(0)
  expect(inactive.named('stroke')).toHaveLength(1)
  expect(inactive.text).toMatchObject({fillStyle: 'blue'})
})

test('the level bar is as long as the level, and the text makes room for it', () => {
  const drawn = badge({ratio: 0.5})
  expect(drawn.named('fillRect').map((call) => call.args)).toEqual([[15, 36, 24, 2], [15, 36, 12, 2]])
  expect(drawn.text.args).toEqual(['NR', 27, 29])
})

test.each([
  ['off', {active: false, ratio: 0.5}],
  ['without a level', {ratio: null}],
])('a badge %s has no bar', (_, patch) => {
  expect(badge(patch).named('fillRect')).toHaveLength(0)
})

test('a pressed badge is lighter', () => {
  const drawn = badge({pressed: true, ratio: 1})
  expect(drawn.text.globalAlpha).toBe(0.6)
  expect(drawn.named('fillRect').map((call) => call.globalAlpha)).toEqual([0.6 * 0.35, 0.6])
})

test('the filter badge shows its curve and its width', () => {
  const {context, calls} = recordingContext()
  drawFilterBadge(context, {left: 0, top: 0, width: 110, height: 26}, {text: '2.4k', ratio: 0.5, color: 'blue', fontFamily: 'mono'})
  const names = calls.map((call) => call.name)
  expect(names.filter((name) => name === 'stroke')).toHaveLength(2) // the frame and the curve
  expect(names).toContain('fill')
  expect(calls.find((call) => call.name === 'fillText')?.args).toEqual(['2.4k', 71, 13])
})
