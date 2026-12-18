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

export interface ReceiverBadgeStyle {
  text: string
  active: boolean
  /** The level from 0 to 1, shown as a bar under the text while the control is on; null for none. */
  ratio: number | null
  /** The badge pressed long enough to open its menu: shown lighter. */
  pressed: boolean
  color: string
  activeTextColor: string
  fontFamily: string
}

/** A badge of the receiver: filled when the control is on, outlined when it is off. */
export function drawReceiverBadge(context: CanvasRenderingContext2D, layout: Rect, style: ReceiverBadgeStyle) {
  context.save()
  if (style.pressed) context.globalAlpha = 0.6
  context.beginPath()
  context.roundRect(layout.left + 1, layout.top + 1, layout.width - 2, layout.height - 2, 4)
  context.fillStyle = style.color
  context.strokeStyle = style.color
  context.lineWidth = 2
  if (style.active) context.fill()
  else context.stroke()

  const textColor = style.active ? style.activeTextColor : style.color
  const showBar = style.active && style.ratio !== null
  context.fillStyle = textColor
  context.font = `bold 12px ${style.fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(style.text, layout.left + layout.width / 2, layout.top + layout.height / 2 - (showBar ? 2 : 0))

  if (showBar && style.ratio !== null) {
    const inset = 5
    const length = (layout.width - inset * 2) * style.ratio
    context.globalAlpha = (style.pressed ? 0.6 : 1) * 0.35
    context.fillRect(layout.left + inset, layout.top + layout.height - 6, layout.width - inset * 2, 2)
    context.globalAlpha = style.pressed ? 0.6 : 1
    context.fillRect(layout.left + inset, layout.top + layout.height - 6, length, 2)
  }
  context.restore()
}
