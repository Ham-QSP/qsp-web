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

/** The space bar as push-to-talk: it does what the TX badge does, wherever the focus is on the page. */

import {onBeforeUnmount} from 'vue'

export interface PttKeyActions {
  /** The key may transmit now; otherwise it is left to the browser. */
  enabled(): boolean
  /** Whether the press is one to hold: its release is then told, or its interruption. */
  press(): boolean
  release(): void
  /** The release may never come. */
  interrupt(): void
}

export interface PttKey {
  /** Interrupts the press under way, if any. */
  interrupt(): void
  /** Something else took over: the release of the key will do nothing. */
  forget(): void
}

/** The types of input where a space is not a character. */
const NOT_TEXT = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']

function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !NOT_TEXT.includes(target.type) && !target.readOnly
  return target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)
}

/** To call in the setup of the component that shows the TX badge: the key works while it is mounted. */
export function usePttKey(actions: PttKeyActions): PttKey {
  let held = false

  /** Neither the browser (scrolling, a click on the focused button) nor a component of the page gets the key. */
  function take(event: KeyboardEvent) {
    event.preventDefault()
    event.stopPropagation()
  }

  function interrupt() {
    if (!held) return
    held = false
    actions.interrupt()
  }

  function onKeyDown(event: KeyboardEvent) {
    // With Command down, a Mac does not tell the release of the other keys
    if (event.key === 'Meta') interrupt()
    if (event.code !== 'Space') return
    if (held && event.repeat) {
      take(event)
      return
    }
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    if (isTextField(event.target) || !actions.enabled()) return
    take(event)
    // Held since before, or its transmission was interrupted: only a new press starts
    if (!event.repeat) held = actions.press()
  }

  function onKeyUp(event: KeyboardEvent) {
    if (event.code !== 'Space') return
    // Also after an interruption: the focused button would be clicked
    if (!isTextField(event.target) && actions.enabled()) take(event)
    if (!held) return
    take(event)
    held = false
    actions.release()
  }

  // In the capture, before the lists and the buttons of the page, which take the space bar for a click
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  onBeforeUnmount(() => {
    held = false
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('keyup', onKeyUp, true)
  })

  return {interrupt, forget: () => { held = false }}
}
