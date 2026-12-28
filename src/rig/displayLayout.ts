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

import {type Config, Direction, Edge, FlexDirection, Gutter, type Node, PositionType, Wrap, type Yoga} from 'yoga-layout/load'

/**
 * Under this width (CSS pixels, as a phone held upright), the badges go on two rows above the frequency, which then
 * takes the whole width.
 */
export const COMPACT_MAX_WIDTH = 600
/** On a wide display, the badges of the receiver go by rows of this many, under the mode and the filter. */
const RECEIVER_BADGES_PER_ROW = 6
/** Under them, the badges of the transmit settings go by rows of this many, beside TX. */
const TRANSMIT_BADGES_PER_ROW = 2
/** Between the badges of a row, and between the rows of a group. */
const BADGE_ROW_GAP = 4
/** On a narrow display, the columns of the two rows of badges: two for TX, six for the badges of the receiver. */
const COMPACT_COLUMNS = 8
/** The badge of the band, under the digits of the frequency. */
export const BAND_BADGE_WIDTH = 64

const layoutParameter: LayoutParameter = {
  rootMargin: 20,
  rootPadding: 20,
  frequencyMinHeight: 50,
  frequencyMinWidth: 200,
  frequencyHeight: 50,
  frequencyFlexGrow: 1,
  frequencyAspectRatio: 2,
  modeContainerWidth: 244,
  modeContainerMinHeight: 50,
  modeContainerPadding: 10,
  modeWidth: 110,
  modeHeight: 26,
  badgeGap: 8,
  receiverBadgeWidth: 34,
  receiverBadgeHeight: 22,
  transmitBadgeWidth: 53,
}

const compactLayoutParameter: CompactLayoutParameter = {
  rootMargin: 8,
  rootPadding: 12,
  modeWidth: 72,
  filterWidth: 110,
  badgeHeight: 26,
  badgeGap: 8,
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
  transmitBadgeWidth: number
}

interface CompactLayoutParameter {
  rootMargin: number
  rootPadding: number
  modeWidth: number
  filterWidth: number
  badgeHeight: number
  badgeGap: number
  frequencyMinHeight: number
}

/** What the display has to place besides the frequency and the mode. */
export interface DisplayContent {
  receiverCount: number
  /** The TX badge. */
  showTransmit: boolean
  /** The badges of the transmit settings, shown with TX only. */
  transmitCount: number
}

export interface DisplayLayout {
  config: Config
  rootNode: Node
  frequencyNode: Node
  modeNode: Node
  filterNode: Node
  /**
   * The mode and the filter go on the row of the band, at the right of it: their top is then the one of the band, known
   * once the digits of the frequency are drawn.
   */
  modeBesideBand: boolean
  /** The badges of the receiver, in the order of the badges. */
  receiverNodes: Node[]
  /** The TX badge; null when it is not shown. */
  transmitNode: Node | null
  /** How far around the TX badge a press counts: on a phone, the gaps up to its neighbours. */
  transmitReach: number
  /** The badges of the transmit settings, in the order of the badges. */
  transmitNodes: Node[]
  /** The margin and the padding of the root, under the content. */
  inset: number
}

interface BadgeGrid {
  count: number
  perRow: number
  badgeWidth: number
  badgeHeight: number
  /** The gap above the first row. */
  gap: number
}

/** Adds rows of badges of the same size at the end of a column. Returns the badges, in order. */
function appendBadgeRows(yogaEngine: Yoga, config: Config, column: Node, grid: BadgeGrid): Node[] {
  const nodes: Node[] = []
  for (let first = 0; first < grid.count; first += grid.perRow) {
    const rowNode = yogaEngine.Node.create(config)
    rowNode.setFlexDirection(FlexDirection.Row)
    rowNode.setMargin(Edge.Top, first === 0 ? grid.gap : BADGE_ROW_GAP)
    column.insertChild(rowNode, column.getChildCount())
    for (let index = first; index < Math.min(grid.count, first + grid.perRow); index++) {
      const node = yogaEngine.Node.create(config)
      node.setWidth(grid.badgeWidth)
      node.setHeight(grid.badgeHeight)
      if (index > first) node.setMargin(Edge.Left, BADGE_ROW_GAP)
      rowNode.insertChild(node, index - first)
      nodes.push(node)
    }
  }
  return nodes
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
  const modeRowNode = yogaEngine.Node.create(config)
  modeRowNode.setFlexDirection(FlexDirection.Row)
  modeRowNode.setGap(Gutter.Column, BADGE_ROW_GAP)
  modeContainerNode.insertChild(modeRowNode, 0)
  modeRowNode.insertChild(modeNode, 0)

  // Beside the mode: the width of the receive filter
  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.modeWidth)
  filterNode.setHeight(parameter.modeHeight)
  modeRowNode.insertChild(filterNode, 1)

  // Under them: the badges of the receiver
  const receiverNodes = appendBadgeRows(yogaEngine, config, modeContainerNode, {
    count: content.receiverCount,
    perRow: RECEIVER_BADGES_PER_ROW,
    badgeWidth: parameter.receiverBadgeWidth,
    badgeHeight: parameter.receiverBadgeHeight,
    gap: parameter.badgeGap,
  })

  // Under them: TX, as wide as the mode and as high as two rows of badges, and the transmit settings beside it
  let transmitNode: Node | null = null
  let transmitNodes: Node[] = []
  if (content.showTransmit) {
    const transmitRowNode = yogaEngine.Node.create(config)
    transmitRowNode.setFlexDirection(FlexDirection.Row)
    transmitRowNode.setGap(Gutter.Column, BADGE_ROW_GAP)
    transmitRowNode.setMargin(Edge.Top, parameter.badgeGap)
    modeContainerNode.insertChild(transmitRowNode, modeContainerNode.getChildCount())

    transmitNode = yogaEngine.Node.create(config)
    transmitNode.setWidth(parameter.modeWidth)
    transmitNode.setHeight(parameter.receiverBadgeHeight * 2 + BADGE_ROW_GAP)
    transmitRowNode.insertChild(transmitNode, 0)

    const settingsNode = yogaEngine.Node.create(config)
    transmitRowNode.insertChild(settingsNode, 1)
    transmitNodes = appendBadgeRows(yogaEngine, config, settingsNode, {
      count: content.transmitCount,
      perRow: TRANSMIT_BADGES_PER_ROW,
      badgeWidth: parameter.transmitBadgeWidth,
      badgeHeight: parameter.receiverBadgeHeight,
      gap: 0,
    })
  }

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeNode, filterNode, receiverNodes, transmitNode, transmitNodes,
    modeBesideBand: false,
    transmitReach: 0,
    inset: parameter.rootMargin + parameter.rootPadding,
  }
}

/**
 * The layout of a narrow display: the badges of the receiver and of the transmit settings on two rows at the top, with
 * TX as high as both at their left, then the frequency across the whole width, and the mode and the filter under it.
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

  // The badges on two rows of COMPACT_COLUMNS: TX takes two columns and both rows, the others go beside it
  const width = canvasWidth - (parameter.rootMargin + parameter.rootPadding) * 2
  const besideTransmit = COMPACT_COLUMNS - 2
  const column = Math.floor((width - parameter.badgeGap - BADGE_ROW_GAP * besideTransmit) / COMPACT_COLUMNS)

  const badgesNode = yogaEngine.Node.create(config)
  badgesNode.setFlexDirection(FlexDirection.Row)
  badgesNode.setGap(Gutter.Column, parameter.badgeGap)
  rootNode.insertChild(badgesNode, 0)

  let transmitNode: Node | null = null
  if (content.showTransmit) {
    transmitNode = yogaEngine.Node.create(config)
    transmitNode.setWidth(column * 2 + BADGE_ROW_GAP)
    transmitNode.setHeight(parameter.badgeHeight * 2 + BADGE_ROW_GAP)
    badgesNode.insertChild(transmitNode, 0)
  }

  const besideNode = yogaEngine.Node.create(config)
  badgesNode.insertChild(besideNode, badgesNode.getChildCount())
  const receiverNodes = appendBadgeRows(yogaEngine, config, besideNode, {
    count: content.receiverCount,
    perRow: besideTransmit,
    badgeWidth: column,
    badgeHeight: parameter.badgeHeight,
    gap: 0,
  })
  const transmitNodes = !content.showTransmit ? [] : appendBadgeRows(yogaEngine, config, besideNode, {
    count: content.transmitCount,
    perRow: besideTransmit,
    badgeWidth: column,
    badgeHeight: parameter.badgeHeight,
    gap: content.receiverCount > 0 ? BADGE_ROW_GAP : 0,
  })

  // Out of the flow: they are drawn on the row of the band, whose height follows the digits
  const modeRowNode = yogaEngine.Node.create(config)
  modeRowNode.setPositionType(PositionType.Absolute)
  modeRowNode.setPosition(Edge.Left, parameter.rootPadding + BAND_BADGE_WIDTH + parameter.badgeGap)
  modeRowNode.setFlexDirection(FlexDirection.Row)
  modeRowNode.setGap(Gutter.Column, parameter.badgeGap)
  rootNode.insertChild(modeRowNode, 1)

  const modeNode = yogaEngine.Node.create(config)
  modeNode.setWidth(parameter.modeWidth)
  modeNode.setHeight(parameter.badgeHeight)
  modeRowNode.insertChild(modeNode, 0)

  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.filterWidth)
  filterNode.setHeight(parameter.badgeHeight)
  modeRowNode.insertChild(filterNode, 1)

  // The frequency takes the rest of the height
  const frequencyNode = yogaEngine.Node.create(config)
  frequencyNode.setMinHeight(parameter.frequencyMinHeight)
  frequencyNode.setMargin(Edge.Top, parameter.badgeGap)
  frequencyNode.setFlexGrow(1)
  rootNode.insertChild(frequencyNode, rootNode.getChildCount())

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeNode, filterNode, receiverNodes, transmitNode, transmitNodes,
    modeBesideBand: true,
    transmitReach: parameter.badgeGap,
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
