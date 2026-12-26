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

import type {Rect} from './displayHitTest'
import {DIMMED_ALPHA} from './receiverBadge'

/**
 * The badge of the receive filter on the display: a band-pass curve, wider or narrower with the filter, and the width
 * in text. Outlined, so that it does not read as a second mode.
 */

/**
 * Where a width stands among the widths of the mode, from 0 (the narrowest) to 1 (the widest), on a logarithmic scale
 * as the widths go from a few hundred Hz to several kHz. 0.5 when there is nothing to compare with.
 */
export function filterShapeRatio(width: number | null, widths: readonly number[]): number {
  if (width === null || widths.length < 2) return 0.5
  const narrowest = Math.log(widths[0])
  const widest = Math.log(widths[widths.length - 1])
  if (widest <= narrowest) return 0.5
  return Math.min(1, Math.max(0, (Math.log(width) - narrowest) / (widest - narrowest)))
}

export interface FilterBadgeStyle {
  text: string
  /** From filterShapeRatio. */
  ratio: number
  /** Shown lighter: the width cannot change for now. */
  dimmed: boolean
  color: string
  fontFamily: string
}

/** The size of the band-pass icon, in CSS pixels. */
export const ICON_WIDTH = 26
export const ICON_HEIGHT = 14
const ICON_PADDING = 6

/**
 * The band-pass curve as an SVG path, in a box of ICON_WIDTH × ICON_HEIGHT from (0, 0): steep skirts with rounded
 * shoulders, around a flat top as wide as the filter. The display draws it with Path2D, the list as SVG.
 */
export function bandPassPath(ratio: number): string {
  const center = ICON_WIDTH / 2
  const base = ICON_HEIGHT
  const peak = 1
  const halfTop = 1.5 + ratio * 6
  const skirt = 3.5
  const foot = halfTop + skirt
  const round = (value: number) => Number(value.toFixed(2))
  const points = [
    `M 0 ${base}`,
    `L ${round(center - foot)} ${base}`,
    `C ${round(center - foot + skirt * 0.7)} ${base} ${round(center - halfTop - skirt * 0.3)} ${peak} ${round(center - halfTop)} ${peak}`,
    `L ${round(center + halfTop)} ${peak}`,
    `C ${round(center + halfTop + skirt * 0.3)} ${peak} ${round(center + foot - skirt * 0.7)} ${base} ${round(center + foot)} ${base}`,
    `L ${ICON_WIDTH} ${base}`,
  ]
  return points.join(' ')
}

function drawBandPass(context: CanvasRenderingContext2D, left: number, top: number, ratio: number, alpha: number) {
  const curve = new Path2D(bandPassPath(ratio))
  context.save()
  context.translate(left, top)
  context.globalAlpha = alpha * 0.25
  context.fill(curve)
  context.globalAlpha = alpha
  context.lineWidth = 1.5
  context.lineJoin = 'round'
  context.stroke(curve)
  context.restore()
}

export function drawFilterBadge(context: CanvasRenderingContext2D, layout: Rect, style: FilterBadgeStyle) {
  const alpha = style.dimmed ? DIMMED_ALPHA : 1
  context.save()
  context.globalAlpha = alpha
  context.strokeStyle = style.color
  context.fillStyle = style.color
  context.lineWidth = 2
  context.beginPath()
  context.roundRect(layout.left + 1, layout.top + 1, layout.width - 2, layout.height - 2, 5)
  context.stroke()

  drawBandPass(context, layout.left + ICON_PADDING, layout.top + (layout.height - ICON_HEIGHT) / 2, style.ratio, alpha)

  const textLeft = layout.left + ICON_PADDING + ICON_WIDTH
  context.font = `bold 13px ${style.fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(style.text, (textLeft + layout.left + layout.width) / 2, layout.top + layout.height / 2)
  context.restore()
}
