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

/** A press released before this time latches the transmission; a longer one transmits while it is held. */
export const SHORT_PRESS_MS = 300

/**
 * The push-to-talk button: what each gesture asks for. It knows nothing of the microphone nor of the agent, which tell
 * it with [ended] that nothing is transmitted any more. Times are in ms, from any clock that only goes forward.
 */
export class PttGesture {
  private state: 'rest' | 'held' | 'latched' = 'rest'
  private pressedAt = 0

  press(now: number): 'start' | 'stop' {
    // Held already: its release was lost. Stopping is the safe answer
    if (this.state !== 'rest') {
      this.state = 'rest'
      return 'stop'
    }
    this.state = 'held'
    this.pressedAt = now
    return 'start'
  }

  release(now: number): 'stop' | null {
    if (this.state !== 'held') return null
    if (now - this.pressedAt < SHORT_PRESS_MS) {
      this.state = 'latched'
      return null
    }
    this.state = 'rest'
    return 'stop'
  }

  /** The gesture is interrupted (pointer cancelled, window that loses the focus): a latched transmission goes on. */
  cancel(): 'stop' | null {
    if (this.state !== 'held') return null
    this.state = 'rest'
    return 'stop'
  }

  /** Nothing is transmitted any more: the release of a button still held will do nothing. */
  ended(): void {
    this.state = 'rest'
  }
}
