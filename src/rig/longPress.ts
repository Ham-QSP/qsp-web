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
 * The press on a badge of the display that has a menu: a tap does what the badge does, a right click opens its menu, and
 * so does a long press unless the display gives it another action.
 */

import {onBeforeUnmount, type ShallowRef, shallowRef} from 'vue'

const LONG_PRESS_DELAY = 600
/** A press that moves farther than this is no longer a tap nor a long press. */
const LONG_PRESS_SLOP = 10
/** How long after the release the browser may still open its context menu, in ms. */
const CONTEXT_MENU_DELAY = 500

interface Press<Badge> {
  badge: Badge
  pointerId: number
  x: number
  y: number
  timer: ReturnType<typeof setTimeout> | null
  /** The long press or the right click did its action: the click that follows the release is not a tap. */
  fired: boolean
  /** The press moved away: neither a tap nor a long press. */
  cancelled: boolean
}

export interface LongPress<Badge> {
  /** The badge held long enough for a long press, drawn lighter as feedback. */
  held: Readonly<ShallowRef<Badge | null>>
  down(event: PointerEvent, badge: Badge): void
  move(event: PointerEvent): void
  up(event: PointerEvent): void
  cancel(event: PointerEvent): void
  /** The click that follows the release of a press, on a badge or elsewhere (null): whether it is a tap on the badge. */
  tapped(badge: Badge | null): boolean
}

/** To call in the setup of the component that draws the badges, which gives it the events of their pointers. */
export function useLongPress<Badge extends string>(
  openMenu: (badge: Badge) => void, onHold: (badge: Badge) => void = openMenu,
): LongPress<Badge> {
  let press: Press<Badge> | null = null
  const held: ShallowRef<Badge | null> = shallowRef(null)
  /**
   * Until when the context menu of the browser is held back: a long touch press fires one, and the menu of the badge,
   * already open, would take it for a click outside it, and close.
   */
  let holdContextMenuUntil = 0

  function stopTimer() {
    if (press === null || press.timer === null) return
    clearTimeout(press.timer)
    press.timer = null
  }

  function down(event: PointerEvent, badge: Badge) {
    const rightClick = event.pointerType === 'mouse' && event.button === 2
    if (event.pointerType === 'mouse' && event.button !== 0 && !rightClick) return
    // Another finger takes the place of the first press, whose release would no longer stop it
    stopTimer()
    holdContextMenuUntil = Infinity
    const started: Press<Badge> = {
      badge, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: null, fired: rightClick, cancelled: false,
    }
    press = started
    if (rightClick) {
      openMenu(badge)
      return
    }
    started.timer = setTimeout(() => {
      started.timer = null
      started.fired = true
      held.value = badge
      navigator.vibrate?.(15)
      onHold(badge)
    }, LONG_PRESS_DELAY)
  }

  function move(event: PointerEvent) {
    if (press === null || event.pointerId !== press.pointerId || press.fired) return
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= LONG_PRESS_SLOP) return
    stopTimer()
    press.cancelled = true
  }

  /** The click that follows decides between a tap and the end of a long press. */
  function up(event: PointerEvent) {
    if (press === null || event.pointerId !== press.pointerId) return
    stopTimer()
    held.value = null
    holdContextMenuUntil = performance.now() + CONTEXT_MENU_DELAY
  }

  function cancel(event: PointerEvent) {
    if (press === null || event.pointerId !== press.pointerId) return
    up(event)
    press = null
  }

  function tapped(badge: Badge | null): boolean {
    const released = press
    press = null
    return badge !== null && released !== null && released.badge === badge && !released.fired && !released.cancelled
  }

  function onContextMenu(event: Event) {
    if (performance.now() < holdContextMenuUntil) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  // In the capture of the window, before the click outside of the menus, which listens on the document
  window.addEventListener('contextmenu', onContextMenu, true)
  onBeforeUnmount(() => {
    stopTimer()
    window.removeEventListener('contextmenu', onContextMenu, true)
  })

  return {held, down, move, up, cancel, tapped}
}
