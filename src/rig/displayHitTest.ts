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

/**
 * The clicks on the display of the transceiver. The canvas is a single surface for the browser: the rectangles of
 * the clickable parts, taken from the Yoga layout when the display is drawn, tell which part is under the pointer.
 */

/** A rectangle in CSS pixels, from the top left corner of the canvas. */
export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** A clickable part of the display. */
export interface HitBox<Id extends string = string> extends Rect {
  id: Id
}

/** What absoluteRect reads of a Yoga node. */
export interface LayoutNode {
  getComputedLayout(): Rect
  getParent(): LayoutNode | null
}

/**
 * The rectangle of a node in the canvas. Yoga gives the position of a node from its parent: the positions of the
 * parents, up to the root, are added.
 */
export function absoluteRect(node: LayoutNode): Rect {
  const {left, top, width, height} = node.getComputedLayout()
  let absoluteLeft = left
  let absoluteTop = top
  for (let parent = node.getParent(); parent !== null; parent = parent.getParent()) {
    const layout = parent.getComputedLayout()
    absoluteLeft += layout.left
    absoluteTop += layout.top
  }
  return {left: absoluteLeft, top: absoluteTop, width, height}
}

/** The rectangle with [margin] more on each side. */
export function widened({left, top, width, height}: Rect, margin: number): Rect {
  return {left: left - margin, top: top - margin, width: width + margin * 2, height: height + margin * 2}
}

/** The part under a point, or null. The last of the list wins, as it is drawn over the others. */
export function hitTest<Id extends string>(boxes: readonly HitBox<Id>[], x: number, y: number): Id | null {
  for (let index = boxes.length - 1; index >= 0; index--) {
    const box = boxes[index]
    if (x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height) return box.id
  }
  return null
}
