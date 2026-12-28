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
import {absoluteRect, type Rect} from '@/rig/displayHitTest'
import {type DisplayContent, freeLayout, layoutDisplay} from '@/rig/displayLayout'

let yoga: Yoga

beforeAll(async () => {
  yoga = await loadYoga()
})

function rects(width: number, shown: Partial<DisplayContent>, height = 300) {
  const content = {receiverCount: 0, showFilter: true, showTransmit: false, transmitCount: 0, ...shown}
  const layout = layoutDisplay(yoga, width, height, content)
  const found = {
    root: absoluteRect(layout.rootNode),
    frequency: absoluteRect(layout.frequencyNode),
    mode: absoluteRect(layout.modeNode),
    filter: absoluteRect(layout.filterNode),
    receiver: layout.receiverNodes.map(absoluteRect),
    tx: layout.transmitNode && absoluteRect(layout.transmitNode),
    transmit: layout.transmitNodes.map(absoluteRect),
    inset: layout.inset,
  }
  freeLayout(layout)
  return found
}

test('on a wide display the filter goes beside the mode', () => {
  const {mode, filter, frequency, inset} = rects(800, {receiverCount: 0, showFilter: true})
  expect(mode).toMatchObject({width: 110, height: 26})
  expect(filter).toEqual({left: mode.left + 110 + 4, top: mode.top, width: 110, height: 26})
  expect(frequency.left).toBeLessThan(mode.left)
  expect(inset).toBe(40)
})

test('the receiver badges go by rows of six under the mode and the filter, as wide as both', () => {
  const {mode, filter, receiver} = rects(800, {receiverCount: 7, showFilter: true})
  expect(receiver).toHaveLength(7)
  expect(receiver[0]).toEqual({left: mode.left, top: mode.top + 26 + 8, width: 34, height: 22})
  expect(receiver.slice(0, 6).map((badge) => badge.left - mode.left)).toEqual([0, 38, 76, 114, 152, 190])
  expect(receiver.slice(0, 6).map((badge) => badge.top)).toEqual(Array(6).fill(receiver[0].top))
  expect(receiver[5].left + 34).toBe(filter.left + filter.width)
  expect(receiver[6]).toMatchObject({left: receiver[0].left, top: receiver[0].top + 26})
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

const everything = {receiverCount: 6, showFilter: true, showTransmit: true, transmitCount: 4}

test('on a wide display TX is as wide as the mode and two badges high, with the settings two by two beside it', () => {
  const {mode, filter, receiver, tx, transmit} = rects(800, everything)
  expect(tx).toEqual({left: mode.left, top: receiver[5].top + 22 + 8, width: 110, height: 48})
  expect(transmit.map(({left, top}) => [left - mode.left, top - tx!.top])).toEqual([[114, 0], [171, 0], [114, 26], [171, 26]])
  expect(transmit[0]).toMatchObject({width: 53, height: 22})
  expect(transmit[3].left + 53).toBe(filter.left + filter.width)
  expect(transmit[3].top + 22).toBe(tx!.top + tx!.height)
})

test('without receiver badges TX goes right under the filter', () => {
  const {filter, tx} = rects(800, {showTransmit: true})
  expect(tx!.top).toBe(filter.top + 26 + 8)
})

test('on a narrow display the transmit badges have their own row, TX first and wider', () => {
  const {mode, receiver, tx, transmit, frequency} = rects(360, everything)
  expect(tx).toMatchObject({left: mode.left, width: 72, height: 26})
  expect(tx!.top).toBe(receiver[0].top + 26 + 8)
  expect(transmit.map(({top}) => top)).toEqual(Array(4).fill(tx!.top))
  expect(transmit[0]).toMatchObject({left: tx!.left + 72 + 8, width: 34})
  expect(frequency.top).toBe(tx!.top + 26 + 8)
})

test.each([360, 599, 600, 1200])('at %i px nothing overlaps nor leaves the display', (width) => {
  const {root, frequency, mode, filter, receiver, tx, transmit} = rects(width, everything, 600)
  const parts: Rect[] = [frequency, mode, filter, ...receiver, tx!, ...transmit]
  expect(parts).toHaveLength(14)
  for (const part of parts) {
    expect(part.left).toBeGreaterThanOrEqual(root.left)
    expect(part.top).toBeGreaterThanOrEqual(root.top)
    expect(part.left + part.width).toBeLessThanOrEqual(root.left + root.width)
    expect(part.top + part.height).toBeLessThanOrEqual(root.top + root.height)
  }
  parts.forEach((a, index) => parts.slice(index + 1).forEach((b) => {
    const apart = a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top
    expect(apart, `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true)
  }))
})

test.each([360, 1200])('at %i px, without transmit badges there is no node for them', (width) => {
  const {tx, transmit} = rects(width, {receiverCount: 6})
  expect(tx).toBeNull()
  expect(transmit).toEqual([])
})

test.each([360, 1200])('at %i px, TX alone takes no room for the settings', (width) => {
  const {tx, transmit} = rects(width, {receiverCount: 6, showTransmit: true})
  expect(tx).not.toBeNull()
  expect(transmit).toEqual([])
})
