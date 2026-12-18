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
 * Tuning by dragging on the frequency of the display.
 *
 * Vertically, the distance from the point of the press sets the speed, as a lever: above the point the frequency goes
 * up, below it goes down; the farther, the larger the step and the faster.
 *
 * Horizontally, the position on the bar sets an offset from the frequency of the press: to the right it goes up, to
 * the left it goes down, and back at the center it is the frequency of the press again.
 *
 * The axes are either locked (the first move out of the dead zone picks one, until the pointer comes back to the
 * center) or combined (the vertical lever moves the base, the horizontal bar adds its offset).
 */

/** Distances in CSS pixels from the point of the press. */
export const DEAD_ZONE = 12

/** The tiers of the speed: up to `until` pixels, `minRate` to `maxRate` steps per second, the step of `stepIndex`. */
interface Tier {
  until: number
  minRate: number
  maxRate: number
}

const TIERS: readonly Tier[] = [
  {until: 40, minRate: 5, maxRate: 20},
  {until: 80, minRate: 10, maxRate: 25},
  {until: 130, minRate: 10, maxRate: 25},
  {until: 210, minRate: 10, maxRate: 30},
]

/** The distance past which the speed no longer grows. */
export const MAX_DRAG_DISTANCE = TIERS[TIERS.length - 1].until

/** The steps in Hz of each tier, by kind of mode. */
const NARROW_STEPS = [10, 100, 1_000, 10_000]
const AM_STEPS = [100, 1_000, 10_000, 100_000]
const FM_STEPS = [1_000, 12_500, 25_000, 100_000]
const WIDE_FM_STEPS = [10_000, 100_000, 1_000_000, 10_000_000]

const AM_MODES = new Set(['AM', 'AMS', 'AMN', 'SAM', 'PKTAM'])
const FM_MODES = new Set(['FM', 'FMN', 'PKTFM', 'P25', 'DSTAR', 'DPMR', 'NXDNVN', 'NXDN_N', 'DCR'])

/** The steps of the tiers for a mode: CW, SSB and data modes tune finely, AM and FM by larger steps. */
export function stepsForMode(mode: string): readonly number[] {
  if (mode === 'WFM') return WIDE_FM_STEPS
  if (FM_MODES.has(mode)) return FM_STEPS
  if (AM_MODES.has(mode)) return AM_STEPS
  return NARROW_STEPS
}

export interface DragSpeed {
  /** 1 up, -1 down, 0 in the dead zone. */
  direction: 1 | -1 | 0
  /** The step in Hz; 0 in the dead zone. */
  step: number
  /** Steps per second. */
  rate: number
  /** From 0 at the dead zone to 1 at the maximal distance, to show the speed. */
  intensity: number
}

/** The speed for a vertical distance from the point of the press, positive upwards. */
export function dragSpeed(offset: number, mode: string): DragSpeed {
  const distance = Math.abs(offset)
  if (distance <= DEAD_ZONE) return {direction: 0, step: 0, rate: 0, intensity: 0}

  const steps = stepsForMode(mode)
  const clamped = Math.min(distance, MAX_DRAG_DISTANCE)
  let from = DEAD_ZONE
  let index = 0
  while (index < TIERS.length - 1 && clamped > TIERS[index].until) {
    from = TIERS[index].until
    index++
  }
  const tier = TIERS[index]
  const progress = (clamped - from) / (tier.until - from)
  return {
    direction: offset > 0 ? 1 : -1,
    step: steps[index],
    rate: tier.minRate + (tier.maxRate - tier.minRate) * progress,
    intensity: (clamped - DEAD_ZONE) / (MAX_DRAG_DISTANCE - DEAD_ZONE),
  }
}

export interface FrequencyLimits {
  lower: number
  upper: number
}

interface FrequencyRange {
  lowerFrequencyHz: bigint
  upperFrequencyHz: bigint
}

/** The range of the transceiver that holds the frequency, or null when none does or the ranges are not known. */
export function frequencyLimits(frequency: number, ranges: readonly FrequencyRange[]): FrequencyLimits | null {
  for (const range of ranges) {
    const lower = Number(range.lowerFrequencyHz)
    const upper = Number(range.upperFrequencyHz)
    if (frequency >= lower && frequency <= upper) return {lower, upper}
  }
  return null
}

/** One step from a frequency: to the next multiple of the step, so that the frequency lands on round values. */
export function stepFrequency(frequency: number, direction: 1 | -1, step: number): number {
  return direction > 0
    ? Math.floor(frequency / step) * step + step
    : Math.ceil(frequency / step) * step - step
}

export interface DragProgress {
  frequency: number
  /** The part of a step not made yet. */
  carry: number
}

/** Moves the frequency for the time elapsed, in seconds, within the limits. */
export function advanceFrequency(
  progress: DragProgress,
  speed: DragSpeed,
  elapsed: number,
  limits: FrequencyLimits | null,
): DragProgress {
  if (speed.direction === 0) return {frequency: progress.frequency, carry: 0}

  let carry = progress.carry + speed.rate * elapsed
  let frequency = progress.frequency
  while (carry >= 1) {
    carry -= 1
    frequency = stepFrequency(frequency, speed.direction, speed.step)
  }
  return {frequency: withinLimits(frequency, limits), carry}
}

/** Sends at most one value per interval; the last value held back goes out with flush. */
export function createSendThrottle<T>(interval: number) {
  let lastSent = -Infinity
  let pending: T | null = null
  return {
    /** The value to send now, or null when it is held back. */
    offer(value: T, now: number): T | null {
      if (now - lastSent >= interval) {
        lastSent = now
        pending = null
        return value
      }
      pending = value
      return null
    },
    /** The value held back, if any. */
    flush(): T | null {
      const value = pending
      pending = null
      lastSent = -Infinity
      return value
    },
  }
}

/** The axes of a drag: one locked by the first move, or both at once. */
export type DragAxisMode = 'locked' | 'combined'
/** The axis of a drag: null while the pointer is in the dead zone, in the locked mode. */
export type DragAxis = 'vertical' | 'horizontal' | 'both' | null

/**
 * The axis once the pointer moved, in the locked mode: the move out of the dead zone picks the axis it is the most
 * along, and keeps it until the pointer comes back to the center, which frees it for the other axis. At the center
 * nothing moves (no speed, no offset), so the frequency does not jump.
 */
export function dragAxis(current: DragAxis, axisMode: DragAxisMode, dx: number, dy: number): DragAxis {
  if (axisMode === 'combined') return 'both'
  if (Math.hypot(dx, dy) <= DEAD_ZONE) return null
  if (current !== null) return current
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
}

/** The offset of the horizontal bar at its ends, and the value it is rounded to, by kind of mode. */
export interface HorizontalSpan {
  span: number
  step: number
}

const NARROW_SPAN: HorizontalSpan = {span: 5_000, step: 10}
const AM_SPAN: HorizontalSpan = {span: 20_000, step: 100}
const FM_SPAN: HorizontalSpan = {span: 100_000, step: 12_500}
const WIDE_FM_SPAN: HorizontalSpan = {span: 200_000, step: 10_000}

export function horizontalSpanForMode(mode: string): HorizontalSpan {
  if (mode === 'WFM') return WIDE_FM_SPAN
  if (FM_MODES.has(mode)) return FM_SPAN
  if (AM_MODES.has(mode)) return AM_SPAN
  return NARROW_SPAN
}

/** The length of the bar on each side of the point of the press, in CSS pixels. */
export interface BarReach {
  left: number
  right: number
}

const MAX_REACH = 150
const MIN_REACH = 60
const SCREEN_MARGIN = 16

/**
 * The length of the bar on each side: up to the edge of the screen, so that a press near an edge still reaches the
 * whole offset on that side, with a shorter bar.
 */
export function barReach(pressX: number, screenWidth: number): BarReach {
  const side = (room: number) => Math.max(MIN_REACH, Math.min(MAX_REACH, room - SCREEN_MARGIN))
  return {left: side(pressX), right: side(screenWidth - pressX)}
}

/**
 * The offset in Hz for a horizontal distance from the point of the press, positive to the right. Progressive, fine
 * near the center and coarse at the ends; past the end of the bar it stays at the end.
 */
export function horizontalOffset(dx: number, reach: BarReach, mode: string): number {
  const {span, step} = horizontalSpanForMode(mode)
  const length = (dx > 0 ? reach.right : reach.left) - DEAD_ZONE
  const distance = Math.max(0, Math.abs(dx) - DEAD_ZONE)
  if (distance === 0 || length <= 0) return 0
  const ratio = Math.min(1, distance / length)
  const offset = Math.round(span * ratio * ratio / step) * step
  return dx > 0 ? offset : -offset
}

/** A frequency within the limits, when there are some. */
export function withinLimits(frequency: number, limits: FrequencyLimits | null): number {
  return limits ? Math.min(limits.upper, Math.max(limits.lower, frequency)) : frequency
}

/** Where a drag is: the base the vertical lever moves, and the offset of the horizontal bar. */
export interface DragState {
  axis: DragAxis
  base: DragProgress
}

/** Where the pointer is, from the point of the press: dx to the right, dy upwards. */
export interface DragInput {
  dx: number
  dy: number
  reach: BarReach
  mode: string
  limits: FrequencyLimits | null
}

export interface DragFrame {
  state: DragState
  /** The offset of the horizontal bar, in Hz. */
  offset: number
  /** The frequency to show and send. */
  frequency: number
}

/** One frame of a drag: the vertical lever moves the base for the time elapsed, the bar adds its offset. */
export function dragFrame(state: DragState, input: DragInput, elapsed: number): DragFrame {
  const vertical = state.axis === 'vertical' || state.axis === 'both'
  const horizontal = state.axis === 'horizontal' || state.axis === 'both'
  const base = vertical
    ? advanceFrequency(state.base, dragSpeed(input.dy, input.mode), elapsed, input.limits)
    : state.base
  const offset = horizontal ? horizontalOffset(input.dx, input.reach, input.mode) : 0
  return {
    state: {axis: state.axis, base},
    offset,
    frequency: withinLimits(base.frequency + offset, input.limits),
  }
}

/** An offset for people: +1.23 kHz, −200 Hz, 0 Hz. */
export function formatOffset(offset: number): string {
  if (offset === 0) return '0 Hz'
  const sign = offset > 0 ? '+' : '−'
  const value = Math.abs(offset)
  const trim = (number: number) => Number(number.toFixed(3)).toString()
  if (value >= 1_000_000) return `${sign}${trim(value / 1_000_000)} MHz`
  if (value >= 1_000) return `${sign}${trim(value / 1_000)} kHz`
  return `${sign}${value} Hz`
}

/** A step for people: 10 Hz, 12.5 kHz, 1 MHz. */
export function formatStep(step: number): string {
  if (step >= 1_000_000) return `${step / 1_000_000} MHz`
  if (step >= 1_000) return `${step / 1_000} kHz`
  return `${step} Hz`
}
