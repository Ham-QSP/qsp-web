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
 * The TX badge of the display: it says what the rig does, as the agent tells it. An outline at receive, filled on the
 * air, and the last seconds before the agent cuts the transmission.
 */

import type {TransmitCapabilities, TransmitStatus} from './transmitControls'

/** The seconds left show in the badge from this many. */
const COUNTDOWN_SECONDS = 30

export interface TransmitBadge {
  text: string
  /** On the air. */
  filled: boolean
  /** Another client is on the air, or what the rig does is no longer known. */
  dimmed: boolean
}

type TimeLimit = Pick<TransmitCapabilities, 'timeLimitSeconds'>

/**
 * The time left before the limit, in ms; null when there is nothing to count. Only for the transmission of this client:
 * one that connects while another transmits does not know since when.
 */
function timeLeft(status: TransmitStatus, capability: TimeLimit | null, now: number): number | null {
  if (status.activity !== 'transmit' || !status.own || status.since === null) return null
  if (!capability || capability.timeLimitSeconds <= 0) return null
  return Math.max(0, status.since + capability.timeLimitSeconds * 1000 - now)
}

/**
 * What the badge shows at [now], in ms since the epoch. After an interruption of the connection, the state is the last
 * one known: it may be over ([unknown]), so nothing is counted.
 */
export function transmitBadge(status: TransmitStatus, capability: TimeLimit | null, now: number, unknown = false): TransmitBadge {
  if (status.activity === 'receive') return {text: 'TX', filled: false, dimmed: false}
  const look = {filled: true, dimmed: !status.own || unknown}
  if (status.activity === 'tune') return {text: 'TUNE', ...look}
  const left = unknown ? null : timeLeft(status, capability, now)
  const seconds = left === null ? Infinity : Math.ceil(left / 1000)
  return {text: seconds <= COUNTDOWN_SECONDS ? `TX ${seconds}` : 'TX', ...look}
}

/** In how many ms the badge changes with the time alone; null when it does not. */
export function nextBadgeChange(
  status: TransmitStatus, capability: TimeLimit | null, now: number, unknown = false,
): number | null {
  if (unknown) return null
  const left = timeLeft(status, capability, now)
  if (left === null || left === 0) return null
  const countdown = COUNTDOWN_SECONDS * 1000
  return left > countdown ? left - countdown : left % 1000 || 1000
}
