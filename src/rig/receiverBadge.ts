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

/** How strong what is shown lighter stays. */
export const DIMMED_ALPHA = 0.6

export interface ReceiverBadgeStyle {
  text: string
  active: boolean
  /** The level from 0 to 1, shown as a bar under the text while the control is on; null for none. */
  ratio: number | null
  /** The level shows in segments instead, on or off, which turn to this color over the half. */
  segments?: {hotColor: string}
  /** Shown lighter: pressed long enough to open its menu, or without effect for now. */
  dimmed: boolean
  color: string
  activeTextColor: string
  /** The text of a dimmed badge that is filled, then drawn at full strength so that it can still be read. */
  dimmedTextColor?: string
  fontFamily: string
  /** In px; 12 by default. */
  fontSize?: number
}

/** From this width, in CSS pixels, a badge has room for more segments. */
const WIDE_BADGE = 50

/** A badge of the display: filled when the control is on, outlined when it is off. */
export function drawReceiverBadge(context: CanvasRenderingContext2D, layout: Rect, style: ReceiverBadgeStyle) {
  context.save()
  if (style.dimmed) context.globalAlpha = DIMMED_ALPHA
  context.beginPath()
  // The line of the outline is 2 px wide, half of it outside its path: both looks then have the same size
  if (style.active) context.roundRect(layout.left, layout.top, layout.width, layout.height, 5)
  else context.roundRect(layout.left + 1, layout.top + 1, layout.width - 2, layout.height - 2, 4)
  context.fillStyle = style.color
  context.strokeStyle = style.color
  context.lineWidth = 2
  if (style.active) context.fill()
  else context.stroke()

  const readable = style.dimmed && style.active ? style.dimmedTextColor : undefined
  const textColor = readable ?? (style.active ? style.activeTextColor : style.color)
  const segmented = style.segments !== undefined && style.ratio !== null
  const showBar = !segmented && style.active && style.ratio !== null
  const wide = layout.width >= WIDE_BADGE
  context.fillStyle = textColor
  context.font = `bold ${style.fontSize ?? (segmented && wide ? 11 : 12)}px ${style.fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  if (readable) context.globalAlpha = 1
  const raised = segmented ? 3 : showBar ? 2 : 0
  context.fillText(style.text, layout.left + layout.width / 2, layout.top + layout.height / 2 - raised)

  if (showBar && style.ratio !== null) {
    const inset = 5
    const length = (layout.width - inset * 2) * style.ratio
    context.globalAlpha = (style.dimmed ? DIMMED_ALPHA : 1) * 0.35
    context.fillRect(layout.left + inset, layout.top + layout.height - 6, layout.width - inset * 2, 2)
    context.globalAlpha = style.dimmed ? DIMMED_ALPHA : 1
    context.fillRect(layout.left + inset, layout.top + layout.height - 6, length, 2)
  }
  if (style.segments && style.ratio !== null) {
    drawSegments(context, layout, {
      ratio: style.ratio, count: wide ? 10 : 7, color: textColor, hotColor: style.segments.hotColor,
      alpha: style.dimmed ? DIMMED_ALPHA : 1,
    })
  }
  context.restore()
}

interface Segments {
  ratio: number
  count: number
  color: string
  hotColor: string
  alpha: number
}

/** The level as on a signal meter. Any level above 0 lights a segment. */
function drawSegments(context: CanvasRenderingContext2D, layout: Rect, {ratio, count, color, hotColor, alpha}: Segments) {
  const inset = 5
  const gap = 1
  const width = (layout.width - inset * 2 - gap * (count - 1)) / count
  const lit = ratio > 0 ? Math.max(1, Math.round(ratio * count)) : 0
  for (let index = 0; index < count; index++) {
    const segment = [layout.left + inset + index * (width + gap), layout.top + layout.height - 7, width, 4] as const
    context.fillStyle = color
    context.globalAlpha = alpha * (index < lit ? 1 : 0.22)
    context.fillRect(...segment)
    // The hot color goes over the other, stronger and stronger from the half
    const heat = ((index + 0.5) / count - 0.5) * 2
    if (index >= lit || heat <= 0) continue
    context.fillStyle = hotColor
    context.globalAlpha = alpha * heat
    context.fillRect(...segment)
  }
}
