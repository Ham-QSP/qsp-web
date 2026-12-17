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
import {absoluteRect, hitTest, type LayoutNode, type Rect} from '../src/rig/displayHitTest.ts'

function node(layout: Rect, parent: LayoutNode | null = null): LayoutNode {
  return {getComputedLayout: () => layout, getParent: () => parent}
}

test('the rectangle of a node adds the positions of its parents', () => {
  const root = node({left: 20, top: 20, width: 600, height: 260})
  const container = node({left: 400, top: 20, width: 100, height: 50}, root)
  const mode = node({left: 10, top: 10, width: 80, height: 26}, container)
  assert.deepEqual(absoluteRect(mode), {left: 430, top: 50, width: 80, height: 26})
  assert.deepEqual(absoluteRect(root), {left: 20, top: 20, width: 600, height: 260})
})

test('a point finds the part under it', () => {
  const boxes = [{id: 'frequency', left: 40, top: 40, width: 300, height: 150}, {id: 'mode', left: 430, top: 50, width: 80, height: 26}]
  assert.equal(hitTest(boxes, 100, 100), 'frequency')
  assert.equal(hitTest(boxes, 430, 50), 'mode')
  assert.equal(hitTest(boxes, 509.9, 75.9), 'mode')
  assert.equal(hitTest(boxes, 510, 60), null)
  assert.equal(hitTest(boxes, 10, 10), null)
  assert.equal(hitTest([], 10, 10), null)
})

test('the last part of the list is over the others', () => {
  const boxes = [{id: 'under', left: 0, top: 0, width: 100, height: 100}, {id: 'over', left: 50, top: 50, width: 10, height: 10}]
  assert.equal(hitTest(boxes, 55, 55), 'over')
  assert.equal(hitTest(boxes, 20, 20), 'under')
})
