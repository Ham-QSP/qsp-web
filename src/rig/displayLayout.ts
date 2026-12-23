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

/** Where the parts of the rig display go, in CSS pixels: a layout for a wide display, another for a narrow one. */

import {Align, type Config, Direction, Display, Edge, FlexDirection, Gutter, type Node, Wrap, type Yoga} from 'yoga-layout/load'

/**
 * Under this width (CSS pixels, as a phone held upright), the badges go in a row above the frequency, which then
 * takes the whole width.
 */
export const COMPACT_MAX_WIDTH = 600
/** On a wide display, the badges of the receiver go by rows of this many, under the filter. */
const RECEIVER_BADGES_PER_ROW = 3
const RECEIVER_ROW_GAP = 4

const layoutParameter: LayoutParameter = {
  rootMargin: 20,
  rootPadding: 20,
  frequencyMinHeight: 50,
  frequencyMinWidth: 200,
  frequencyHeight: 50,
  frequencyFlexGrow: 1,
  frequencyAspectRatio: 2,
  modeContainerWidth: 130,
  modeContainerMinHeight: 50,
  modeContainerPadding: 10,
  modeWidth: 110,
  modeHeight: 26,
  badgeGap: 8,
  receiverBadgeWidth: 34,
  receiverBadgeHeight: 22,
}

const compactLayoutParameter: CompactLayoutParameter = {
  rootMargin: 8,
  rootPadding: 12,
  modeWidth: 72,
  filterWidth: 110,
  badgeHeight: 26,
  badgeGap: 8,
  receiverBadgeWidth: 34,
  receiverBadgeGap: 4,
  frequencyMinHeight: 40,
}

interface LayoutParameter {
  rootMargin: number
  rootPadding: number
  frequencyMinHeight: number
  frequencyMinWidth: number
  frequencyHeight: number
  frequencyFlexGrow: number
  frequencyAspectRatio: number
  modeContainerWidth: number
  modeContainerMinHeight: number
  modeContainerPadding: number
  modeWidth: number
  modeHeight: number
  badgeGap: number
  receiverBadgeWidth: number
  receiverBadgeHeight: number
}

interface CompactLayoutParameter {
  rootMargin: number
  rootPadding: number
  modeWidth: number
  filterWidth: number
  badgeHeight: number
  badgeGap: number
  receiverBadgeWidth: number
  receiverBadgeGap: number
  frequencyMinHeight: number
}

/** What the display has to place besides the frequency and the mode. */
export interface DisplayContent {
  receiverCount: number
  showFilter: boolean
}

export interface DisplayLayout {
  config: Config
  rootNode: Node
  frequencyNode: Node
  modeNode: Node
  filterNode: Node
  /** The badges of the receiver, in the order of the badges. */
  receiverNodes: Node[]
  /** The margin and the padding of the root, under the content. */
  inset: number
}

function buildDisplayLayout(
  yogaEngine: Yoga,
  canvasWidth: number,
  canvasHeight: number,
  parameter: LayoutParameter,
  content: DisplayContent,
): DisplayLayout {
  const config = yogaEngine.Config.create()
  config.setUseWebDefaults(false)

  const rootNode = yogaEngine.Node.create(config)
  rootNode.setWidth(canvasWidth - parameter.rootMargin * 2)
  rootNode.setHeight(canvasHeight - parameter.rootMargin * 2)
  rootNode.setMargin(Edge.All, parameter.rootMargin)
  rootNode.setPadding(Edge.All, parameter.rootPadding)
  rootNode.setFlexWrap(Wrap.Wrap)
  rootNode.setFlexDirection(FlexDirection.Row)

  const frequencyNode = yogaEngine.Node.create(config)
  frequencyNode.setMinHeight(parameter.frequencyMinHeight)
  frequencyNode.setMinWidth(parameter.frequencyMinWidth)
  frequencyNode.setHeight(parameter.frequencyHeight)
  frequencyNode.setFlexGrow(parameter.frequencyFlexGrow)
  frequencyNode.setAspectRatio(parameter.frequencyAspectRatio)
  rootNode.insertChild(frequencyNode, 0)

  const modeContainerNode = yogaEngine.Node.create(config)
  modeContainerNode.setWidth(parameter.modeContainerWidth)
  modeContainerNode.setMinHeight(parameter.modeContainerMinHeight)
  modeContainerNode.setPadding(Edge.All, parameter.modeContainerPadding)
  rootNode.insertChild(modeContainerNode, 1)

  const modeNode = yogaEngine.Node.create(config)
  modeNode.setWidth(parameter.modeWidth)
  modeNode.setHeight(parameter.modeHeight)
  modeContainerNode.insertChild(modeNode, 0)

  // Under the mode: the width of the receive filter
  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.modeWidth)
  filterNode.setHeight(parameter.modeHeight)
  filterNode.setMargin(Edge.Top, parameter.badgeGap)
  modeContainerNode.insertChild(filterNode, 1)

  // Under the filter: the badges of the receiver, RECEIVER_BADGES_PER_ROW side by side on each row
  const receiverNodes: Node[] = []
  const rowCount = Math.max(1, Math.ceil(content.receiverCount / RECEIVER_BADGES_PER_ROW))
  for (let row = 0; row < rowCount; row++) {
    const receiverRowNode = yogaEngine.Node.create(config)
    receiverRowNode.setFlexDirection(FlexDirection.Row)
    receiverRowNode.setMargin(Edge.Top, row === 0 ? parameter.badgeGap : RECEIVER_ROW_GAP)
    modeContainerNode.insertChild(receiverRowNode, 2 + row)
    const first = row * RECEIVER_BADGES_PER_ROW
    const last = Math.min(content.receiverCount, first + RECEIVER_BADGES_PER_ROW)
    for (let index = first; index < last; index++) {
      const node = yogaEngine.Node.create(config)
      node.setWidth(parameter.receiverBadgeWidth)
      node.setHeight(parameter.receiverBadgeHeight)
      if (index > first) {
        node.setMargin(Edge.Left, (parameter.modeWidth - parameter.receiverBadgeWidth * RECEIVER_BADGES_PER_ROW) / (RECEIVER_BADGES_PER_ROW - 1))
      }
      receiverRowNode.insertChild(node, index - first)
      receiverNodes.push(node)
    }
  }

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeNode, filterNode, receiverNodes,
    inset: parameter.rootMargin + parameter.rootPadding,
  }
}

/**
 * The layout of a narrow display: the badges in a row at the top, wrapping when they do not fit, and the frequency
 * under them across the whole width.
 */
function buildCompactLayout(
  yogaEngine: Yoga,
  canvasWidth: number,
  canvasHeight: number,
  parameter: CompactLayoutParameter,
  content: DisplayContent,
): DisplayLayout {
  const config = yogaEngine.Config.create()
  config.setUseWebDefaults(false)

  const rootNode = yogaEngine.Node.create(config)
  rootNode.setWidth(canvasWidth - parameter.rootMargin * 2)
  rootNode.setHeight(canvasHeight - parameter.rootMargin * 2)
  rootNode.setMargin(Edge.All, parameter.rootMargin)
  rootNode.setPadding(Edge.All, parameter.rootPadding)
  rootNode.setFlexDirection(FlexDirection.Column)

  const badgeRowNode = yogaEngine.Node.create(config)
  badgeRowNode.setFlexDirection(FlexDirection.Row)
  badgeRowNode.setFlexWrap(Wrap.Wrap)
  badgeRowNode.setAlignItems(Align.Center)
  badgeRowNode.setGap(Gutter.All, parameter.badgeGap)
  rootNode.insertChild(badgeRowNode, 0)

  const modeNode = yogaEngine.Node.create(config)
  modeNode.setWidth(parameter.modeWidth)
  modeNode.setHeight(parameter.badgeHeight)
  badgeRowNode.insertChild(modeNode, 0)

  // A badge not shown takes no room in the row
  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.filterWidth)
  filterNode.setHeight(parameter.badgeHeight)
  if (!content.showFilter) filterNode.setDisplay(Display.None)
  badgeRowNode.insertChild(filterNode, 1)

  // NR, NB and PRE stay together, closer to one another than to the other badges
  const receiverGroupNode = yogaEngine.Node.create(config)
  receiverGroupNode.setFlexDirection(FlexDirection.Row)
  receiverGroupNode.setGap(Gutter.Column, parameter.receiverBadgeGap)
  if (content.receiverCount === 0) receiverGroupNode.setDisplay(Display.None)
  badgeRowNode.insertChild(receiverGroupNode, 2)
  const receiverNodes = Array.from({length: content.receiverCount}, (_, index) => {
    const node = yogaEngine.Node.create(config)
    node.setWidth(parameter.receiverBadgeWidth)
    node.setHeight(parameter.badgeHeight)
    receiverGroupNode.insertChild(node, index)
    return node
  })

  // The frequency takes the rest of the height
  const frequencyNode = yogaEngine.Node.create(config)
  frequencyNode.setMinHeight(parameter.frequencyMinHeight)
  frequencyNode.setMargin(Edge.Top, parameter.badgeGap)
  frequencyNode.setFlexGrow(1)
  rootNode.insertChild(frequencyNode, 1)

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeNode, filterNode, receiverNodes,
    inset: parameter.rootMargin + parameter.rootPadding,
  }
}

/** The compact layout under COMPACT_MAX_WIDTH, the wide one from there. */
export function layoutDisplay(yoga: Yoga, width: number, height: number, content: DisplayContent): DisplayLayout {
  return width < COMPACT_MAX_WIDTH
    ? buildCompactLayout(yoga, width, height, compactLayoutParameter, content)
    : buildDisplayLayout(yoga, width, height, layoutParameter, content)
}

/** Releases the memory of a layout, once drawn. */
export function freeLayout(layout: DisplayLayout): void {
  layout.rootNode.freeRecursive()
  layout.config.free()
}
