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

import {beforeAll, expect, test} from 'vitest'
import {loadYoga, type Yoga} from 'yoga-layout/load'
import {absoluteRect} from '@/rig/displayHitTest'
import {type DisplayContent, freeLayout, layoutDisplay} from '@/rig/displayLayout'

let yoga: Yoga

beforeAll(async () => {
  yoga = await loadYoga()
})

function rects(width: number, content: DisplayContent) {
  const layout = layoutDisplay(yoga, width, 300, content)
  const found = {
    root: absoluteRect(layout.rootNode),
    frequency: absoluteRect(layout.frequencyNode),
    mode: absoluteRect(layout.modeNode),
    filter: absoluteRect(layout.filterNode),
    receiver: layout.receiverNodes.map(absoluteRect),
    inset: layout.inset,
  }
  freeLayout(layout)
  return found
}

test('on a wide display the filter goes under the mode', () => {
  const {mode, filter, frequency, inset} = rects(800, {receiverCount: 0, showFilter: true})
  expect(mode).toMatchObject({width: 110, height: 26})
  expect(filter).toEqual({left: mode.left, top: mode.top + 26 + 8, width: 110, height: 26})
  expect(frequency.left).toBeLessThan(mode.left)
  expect(inset).toBe(40)
})

test('the receiver badges go by rows of three under the filter', () => {
  const {filter, receiver} = rects(800, {receiverCount: 6, showFilter: true})
  expect(receiver).toHaveLength(6)
  expect(receiver[0]).toEqual({left: filter.left, top: filter.top + 26 + 8, width: 34, height: 22})
  expect(receiver.slice(0, 3).map((badge) => badge.left - filter.left)).toEqual([0, 38, 76])
  expect(receiver.slice(0, 3).map((badge) => badge.top)).toEqual(Array(3).fill(receiver[0].top))
  expect(receiver[3]).toMatchObject({left: receiver[0].left, top: receiver[0].top + 26})
})

test('on a narrow display the frequency takes the whole width under the badges', () => {
  const {frequency, mode, filter, receiver} = rects(400, {receiverCount: 3, showFilter: true})
  expect(frequency.width).toBe(360)
  expect(frequency.top).toBe(mode.top + mode.height + 8)
  expect(filter).toMatchObject({left: mode.left + 72 + 8, top: mode.top, width: 110})
  expect(receiver.map((badge) => badge.left - receiver[0].left)).toEqual([0, 38, 76])
})

test('without a filter its room is given back', () => {
  const {mode, receiver} = rects(400, {receiverCount: 3, showFilter: false})
  expect(receiver[0].left).toBe(mode.left + 72 + 8)
})

test('the layout changes at 600 px', () => {
  expect(rects(599, {receiverCount: 0, showFilter: true}).mode.width).toBe(72)
  expect(rects(600, {receiverCount: 0, showFilter: true}).mode.width).toBe(110)
})
