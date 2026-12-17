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

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {filterWidths, formatFilterWidth, normalFilterWidth} from '../src/rig/filterWidth.ts'
import {bandPassPath, filterShapeRatio, ICON_HEIGHT, ICON_WIDTH} from '../src/rig/filterBadge.ts'

const filters = [
  {mode: 'USB', normalWidthHz: 2_400, widthsHz: [1_800, 2_400, 3_000]},
  {mode: 'CW', normalWidthHz: 500, widthsHz: [250, 1_200]},
  {mode: 'AM', normalWidthHz: 0, widthsHz: []},
]

test('the widths of the mode, narrowest first, with the normal one', () => {
  assert.deepEqual(filterWidths(filters, 'USB'), [1_800, 2_400, 3_000])
  assert.deepEqual(filterWidths(filters, 'CW'), [250, 500, 1_200])
})

test('a mode without filters has no choice', () => {
  assert.deepEqual(filterWidths(filters, 'FM'), [])
  assert.deepEqual(filterWidths(filters, 'AM'), [])
  assert.deepEqual(filterWidths([], 'USB'), [])
})

test('the normal width of the mode', () => {
  assert.equal(normalFilterWidth(filters, 'USB'), 2_400)
  assert.equal(normalFilterWidth(filters, 'AM'), null)
  assert.equal(normalFilterWidth(filters, 'FM'), null)
})

test('the widths read in Hz or kHz', () => {
  assert.equal(formatFilterWidth(250), '250 Hz')
  assert.equal(formatFilterWidth(2_400), '2.4 kHz')
  assert.equal(formatFilterWidth(15_000), '15 kHz')
  assert.equal(formatFilterWidth(2_750), '2.75 kHz')
})

test('the curve of the badge follows the width among the widths of the mode', () => {
  const widths = [250, 500, 1_200, 2_400]
  assert.equal(filterShapeRatio(250, widths), 0)
  assert.equal(filterShapeRatio(2_400, widths), 1)
  const middle = filterShapeRatio(500, widths)
  assert.ok(middle > 0 && middle < filterShapeRatio(1_200, widths))
  assert.equal(filterShapeRatio(10_000, widths), 1)
  assert.equal(filterShapeRatio(null, widths), 0.5)
  assert.equal(filterShapeRatio(2_400, [2_400]), 0.5)
})

test('the band-pass path is wider for a wider filter, within the icon', () => {
  const span = (ratio: number) => {
    const xs = bandPassPath(ratio).match(/-?\d+(\.\d+)?/g)!.map(Number).filter((_, index) => index % 2 === 0)
    return {min: Math.min(...xs), max: Math.max(...xs)}
  }
  const plateau = (ratio: number) => {
    const match = bandPassPath(ratio).match(/ (\d+(?:\.\d+)?) 1 L (\d+(?:\.\d+)?) 1 /)!
    return Number(match[2]) - Number(match[1])
  }
  assert.ok(plateau(1) > plateau(0.5))
  assert.ok(plateau(0.5) > plateau(0))
  assert.equal(span(1).min, 0)
  assert.equal(span(1).max, ICON_WIDTH)
  assert.ok(bandPassPath(0).startsWith(`M 0 ${ICON_HEIGHT}`))
})
