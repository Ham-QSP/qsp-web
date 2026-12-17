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

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceFrequency,
  createSendThrottle,
  dragSpeed,
  formatStep,
  frequencyLimits,
  MAX_DRAG_DISTANCE,
  stepFrequency,
  stepsForMode,
} from '../src/rig/frequencyDrag.ts'

test('nothing moves in the dead zone', () => {
  assert.deepEqual(dragSpeed(0, 'USB'), {direction: 0, step: 0, rate: 0, intensity: 0})
  assert.equal(dragSpeed(12, 'USB').direction, 0)
  assert.equal(dragSpeed(-12, 'USB').direction, 0)
})

test('up raises the frequency, down lowers it', () => {
  assert.equal(dragSpeed(20, 'USB').direction, 1)
  assert.equal(dragSpeed(-20, 'USB').direction, -1)
})

test('the farther, the larger the step and the faster', () => {
  assert.equal(dragSpeed(20, 'CW').step, 10)
  assert.equal(dragSpeed(60, 'CW').step, 100)
  assert.equal(dragSpeed(100, 'CW').step, 1_000)
  assert.equal(dragSpeed(-200, 'CW').step, 10_000)
  assert.ok(dragSpeed(39, 'CW').rate > dragSpeed(15, 'CW').rate)
  assert.ok(dragSpeed(100, 'CW').intensity > dragSpeed(20, 'CW').intensity)
})

test('past the maximal distance the speed no longer grows', () => {
  assert.deepEqual(dragSpeed(MAX_DRAG_DISTANCE + 200, 'USB'), dragSpeed(MAX_DRAG_DISTANCE, 'USB'))
  assert.equal(dragSpeed(MAX_DRAG_DISTANCE, 'USB').intensity, 1)
})

test('the steps follow the mode', () => {
  assert.deepEqual(stepsForMode('CW'), [10, 100, 1_000, 10_000])
  assert.deepEqual(stepsForMode('USB'), [10, 100, 1_000, 10_000])
  assert.equal(stepsForMode('AM')[0], 100)
  assert.equal(stepsForMode('FM')[1], 12_500)
  assert.equal(stepsForMode('WFM')[0], 10_000)
  assert.equal(stepsForMode('')[0], 10)
})

test('a step lands on a multiple of the step', () => {
  assert.equal(stepFrequency(14_074_123, 1, 100), 14_074_200)
  assert.equal(stepFrequency(14_074_123, -1, 100), 14_074_100)
  assert.equal(stepFrequency(14_074_100, 1, 100), 14_074_200)
  assert.equal(stepFrequency(14_074_100, -1, 100), 14_074_000)
  assert.equal(stepFrequency(145_500_000, 1, 12_500), 145_512_500)
})

test('the frequency moves by the rate times the time, the rest is carried', () => {
  const speed = {direction: 1 as const, step: 10, rate: 10, intensity: 0.1}
  let progress = {frequency: 7_000_000, carry: 0}
  progress = advanceFrequency(progress, speed, 0.25, null)
  assert.equal(progress.frequency, 7_000_020)
  assert.equal(progress.carry, 0.5)
  progress = advanceFrequency(progress, speed, 0.05, null)
  assert.equal(progress.frequency, 7_000_030)
})

test('the frequency stays within the limits', () => {
  const up = {direction: 1 as const, step: 10_000, rate: 30, intensity: 1}
  const limits = {lower: 7_000_000, upper: 7_200_000}
  assert.equal(advanceFrequency({frequency: 7_195_000, carry: 0}, up, 1, limits).frequency, 7_200_000)
  const down = {...up, direction: -1 as const}
  assert.equal(advanceFrequency({frequency: 7_005_000, carry: 0}, down, 1, limits).frequency, 7_000_000)
})

test('the dead zone drops the carry', () => {
  const still = {direction: 0 as const, step: 0, rate: 0, intensity: 0}
  assert.deepEqual(advanceFrequency({frequency: 7_000_000, carry: 0.9}, still, 1, null), {frequency: 7_000_000, carry: 0})
})

test('the limits are the range that holds the frequency', () => {
  const ranges = [
    {lowerFrequencyHz: 30_000n, upperFrequencyHz: 60_000_000n},
    {lowerFrequencyHz: 144_000_000n, upperFrequencyHz: 146_000_000n},
  ]
  assert.deepEqual(frequencyLimits(145_000_000, ranges), {lower: 144_000_000, upper: 146_000_000})
  assert.equal(frequencyLimits(100_000_000, ranges), null)
  assert.equal(frequencyLimits(14_000_000, []), null)
})

test('the sends are throttled, the last value goes out at the end', () => {
  const throttle = createSendThrottle<number>(50)
  assert.equal(throttle.offer(1, 0), 1)
  assert.equal(throttle.offer(2, 20), null)
  assert.equal(throttle.offer(3, 40), null)
  assert.equal(throttle.offer(4, 50), 4)
  assert.equal(throttle.offer(5, 60), null)
  assert.equal(throttle.flush(), 5)
  assert.equal(throttle.flush(), null)
  assert.equal(throttle.offer(6, 61), 6)
})

test('the steps read in Hz, kHz or MHz', () => {
  assert.equal(formatStep(10), '10 Hz')
  assert.equal(formatStep(1_000), '1 kHz')
  assert.equal(formatStep(12_500), '12.5 kHz')
  assert.equal(formatStep(10_000_000), '10 MHz')
})
