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
  const content = {receiverCount: 0, showTransmit: false, transmitCount: 0, ...shown}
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
    modeBesideBand: layout.modeBesideBand,
  }
  freeLayout(layout)
  return found
}

test('on a wide display the filter goes beside the mode', () => {
  const {mode, filter, frequency, inset} = rects(800, {receiverCount: 0})
  expect(mode).toMatchObject({width: 110, height: 26})
  expect(filter).toEqual({left: mode.left + 110 + 4, top: mode.top, width: 110, height: 26})
  expect(frequency.left).toBeLessThan(mode.left)
  expect(inset).toBe(40)
})

test('the receiver badges go by rows of six under the mode and the filter, as wide as both', () => {
  const {mode, filter, receiver} = rects(800, {receiverCount: 7})
  expect(receiver).toHaveLength(7)
  expect(receiver[0]).toEqual({left: mode.left, top: mode.top + 26 + 8, width: 34, height: 22})
  expect(receiver.slice(0, 6).map((badge) => badge.left - mode.left)).toEqual([0, 38, 76, 114, 152, 190])
  expect(receiver.slice(0, 6).map((badge) => badge.top)).toEqual(Array(6).fill(receiver[0].top))
  expect(receiver[5].left + 34).toBe(filter.left + filter.width)
  expect(receiver[6]).toMatchObject({left: receiver[0].left, top: receiver[0].top + 26})
})

test('on a narrow display the receiver badges have one row at the top, and the frequency takes the whole width under it', () => {
  const {root, frequency, receiver} = rects(400, {receiverCount: 6})
  expect(frequency).toMatchObject({left: root.left + 12, width: 360})
  expect(receiver.map(({top}) => top)).toEqual(Array(6).fill(root.top + 12))
  expect(receiver.map((badge) => badge.left - frequency.left)).toEqual([0, 45, 90, 135, 180, 225])
  expect(receiver[0]).toMatchObject({width: 41, height: 26})
  expect(frequency.top).toBe(receiver[0].top + 26 + 8)
})

test('on a narrow display the mode and the filter leave the room of the band, beside which they go', () => {
  const {mode, filter, frequency, modeBesideBand} = rects(360, {})
  expect(modeBesideBand).toBe(true)
  expect(mode).toMatchObject({left: frequency.left + 72 + 8, width: 72, height: 26})
  expect(filter).toMatchObject({left: mode.left + 72 + 8, width: 110, height: 26})
  expect(rects(800, {}).modeBesideBand).toBe(false)
})

test('the layout changes at 600 px', () => {
  expect(rects(599, {receiverCount: 0}).mode.width).toBe(72)
  expect(rects(600, {receiverCount: 0}).mode.width).toBe(110)
})

const everything = {receiverCount: 6, showTransmit: true, transmitCount: 4}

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

test('on a narrow display the badges go on two rows, with TX two by two at their left', () => {
  const {root, receiver, tx, transmit, frequency} = rects(360, everything)
  expect(tx).toEqual({left: root.left + 12, top: root.top + 12, width: 36 * 2 + 4, height: 26 * 2 + 4})
  expect(receiver.map(({left}) => left - tx!.left)).toEqual([84, 124, 164, 204, 244, 284])
  expect(receiver.map(({top}) => top)).toEqual(Array(6).fill(tx!.top))
  // The same columns for both rows
  expect(transmit.map(({left, width}) => [left, width])).toEqual(receiver.slice(0, 4).map(({left, width}) => [left, width]))
  expect(transmit.map(({top}) => top)).toEqual(Array(4).fill(tx!.top + 30))
  expect(receiver[5].left + receiver[5].width).toBe(frequency.left + frequency.width)
  expect(frequency.top).toBe(tx!.top + 56 + 8)
})

test.each([320, 360, 599, 600, 1200])('at %i px nothing overlaps nor leaves the display', (width) => {
  const {root, frequency, mode, filter, receiver, tx, transmit, modeBesideBand} = rects(width, everything, 600)
  // Beside the band, the mode and the filter have their height from the drawing: see the tests of the display
  const parts: Rect[] = [frequency, ...(modeBesideBand ? [] : [mode, filter]), ...receiver, tx!, ...transmit]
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
