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
 * Tuning by dragging on the frequency of the display: the distance from the point of the press sets the speed, as a
 * lever. Above the point the frequency goes up, below it goes down; the farther, the larger the step and the faster.
 */

/** Distances in CSS pixels from the point of the press. */
const DEAD_ZONE = 12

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
  if (limits) frequency = Math.min(limits.upper, Math.max(limits.lower, frequency))
  return {frequency, carry}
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

/** A step for people: 10 Hz, 12.5 kHz, 1 MHz. */
export function formatStep(step: number): string {
  if (step >= 1_000_000) return `${step / 1_000_000} MHz`
  if (step >= 1_000) return `${step / 1_000} kHz`
  return `${step} Hz`
}
