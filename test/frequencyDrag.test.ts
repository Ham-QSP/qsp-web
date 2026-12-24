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

import {test} from 'vitest'
import assert from 'node:assert/strict'
import {
  advanceFrequency,
  barReach,
  createSendThrottle,
  DEAD_ZONE,
  dragAxis,
  dragFrame,
  dragSpeed,
  formatOffset,
  formatStep,
  horizontalOffset,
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

test('the steps per second of each tier, from its start to its end', () => {
  assert.equal(dragSpeed(40, 'USB').rate, 10)
  assert.equal(dragSpeed(80, 'USB').rate, 12.5)
  assert.equal(dragSpeed(130, 'USB').rate, 12.5)
  assert.equal(dragSpeed(MAX_DRAG_DISTANCE, 'USB').rate, 15)
  assert.equal(dragSpeed(DEAD_ZONE + 0.001, 'USB').rate.toFixed(2), '2.50')
  assert.equal(dragSpeed(40.001, 'USB').rate.toFixed(2), '5.00')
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

test('locked: the first move out of the dead zone picks the axis and keeps it', () => {
  assert.equal(dragAxis(null, 'locked', 5, 5), null)
  assert.equal(dragAxis(null, 'locked', 20, 5), 'horizontal')
  assert.equal(dragAxis(null, 'locked', -20, 5), 'horizontal')
  assert.equal(dragAxis(null, 'locked', 5, -20), 'vertical')
  assert.equal(dragAxis(null, 'locked', 15, 15), 'vertical')
  assert.equal(dragAxis('horizontal', 'locked', 0, 100), 'horizontal')
  assert.equal(dragAxis('vertical', 'locked', 100, 0), 'vertical')
})

test('locked: back at the center, the axis is free again for the other one', () => {
  assert.equal(dragAxis('vertical', 'locked', 3, -4), null)
  assert.equal(dragAxis('horizontal', 'locked', 0, 0), null)
  assert.equal(dragAxis(null, 'locked', 0, 40), 'vertical')
  assert.equal(dragAxis(null, 'locked', -40, 0), 'horizontal')
})

test('locked: a vertical drag, back at the center, then a horizontal one starts from the new frequency', () => {
  const reach = {left: 150, right: 150}
  const input = {reach, mode: 'USB', limits: null}
  let state = {axis: dragAxis(null, 'locked', 0, 30), base: {frequency: 14_074_000, carry: 0}}
  let frame = dragFrame(state, {...input, dx: 0, dy: 30}, 1)
  const moved = frame.frequency
  assert.ok(moved > 14_074_000)
  state = {...frame.state, axis: dragAxis(frame.state.axis, 'locked', 0, 0)}
  frame = dragFrame(state, {...input, dx: 0, dy: 0}, 1)
  assert.equal(frame.frequency, moved)
  state = {...frame.state, axis: dragAxis(frame.state.axis, 'locked', 150, 0)}
  assert.equal(state.axis, 'horizontal')
  frame = dragFrame(state, {...input, dx: 150, dy: 0}, 1)
  assert.equal(frame.frequency, moved + 1_380)
})

test('combined: both axes at once', () => {
  assert.equal(dragAxis(null, 'combined', 0, 0), 'both')
})

test('the bar reaches each edge of the display', () => {
  assert.deepEqual(barReach(500, {left: 0, right: 1400}), {left: 500, right: 900})
  assert.deepEqual(barReach(120, {left: 100, right: 700}), {left: 20, right: 580})
  // A press on the very edge, or rounded past it: no bar on that side
  assert.deepEqual(barReach(99, {left: 100, right: 700}), {left: 0, right: 601})
})

test('the offset of the bar grows by 10 Hz per pixel past the dead zone, on both sides', () => {
  const reach = {left: 500, right: 900}
  assert.equal(horizontalOffset(0, reach, 'USB'), 0)
  assert.equal(horizontalOffset(DEAD_ZONE, reach, 'USB'), 0)
  assert.equal(horizontalOffset(DEAD_ZONE + 1, reach, 'USB'), 10)
  assert.equal(horizontalOffset(DEAD_ZONE + 100, reach, 'USB'), 1_000)
  assert.equal(horizontalOffset(DEAD_ZONE + 101, reach, 'USB'), 1_010)
  assert.equal(horizontalOffset(-(DEAD_ZONE + 100), reach, 'USB'), -1_000)
  // Coordinates of a pointer are not whole pixels: the offset stays a multiple of 10 Hz
  assert.equal(horizontalOffset(DEAD_ZONE + 3.4, reach, 'USB'), 30)
})

test('the other modes move faster than SSB, CW and the data modes, and land on their steps', () => {
  const reach = {left: 500, right: 900}
  const at = (mode: string, pixels: number) => horizontalOffset(DEAD_ZONE + pixels, reach, mode)
  for (const mode of ['USB', 'LSB', 'CW', 'RTTY', 'PKTUSB']) assert.equal(at(mode, 100), 1_000)
  assert.equal(at('AM', 100), 10_000)
  assert.equal(at('AM', 101), 10_100)
  assert.equal(at('FM', 100), 50_000)
  // FM lands on the channels of 12.5 kHz
  assert.equal(at('FM', 110), 50_000)
  assert.equal(at('FM', 120), 62_500)
  assert.equal(at('WFM', 100), 100_000)
  assert.equal(at('WFM', 104), 100_000)
  assert.equal(horizontalOffset(-(DEAD_ZONE + 100), reach, 'FM'), -50_000)
})

test('past an edge of the display the offset stays at its end', () => {
  const reach = {left: 50, right: 300}
  assert.equal(horizontalOffset(1_000, reach, 'USB'), (300 - DEAD_ZONE) * 10)
  assert.equal(horizontalOffset(-1_000, reach, 'USB'), -(50 - DEAD_ZONE) * 10)
  assert.equal(horizontalOffset(-1_000, {left: 0, right: 300}, 'USB'), 0)
})

test('horizontal: the frequency is the one of the press plus the offset, back at the center it is the same', () => {
  const state = {axis: 'horizontal' as const, base: {frequency: 14_074_000, carry: 0}}
  const input = {dx: 150, dy: 100, reach: {left: 150, right: 150}, mode: 'USB', limits: null}
  const right = dragFrame(state, input, 1)
  assert.equal(right.frequency, 14_075_380)
  assert.equal(right.offset, 1_380)
  assert.equal(right.state.base.frequency, 14_074_000)
  assert.equal(dragFrame(right.state, {...input, dx: 0}, 1).frequency, 14_074_000)
})

test('vertical: the bar adds nothing', () => {
  const state = {axis: 'vertical' as const, base: {frequency: 14_074_000, carry: 0}}
  const frame = dragFrame(state, {dx: 150, dy: 20, reach: {left: 150, right: 150}, mode: 'USB', limits: null}, 1)
  assert.equal(frame.offset, 0)
  assert.ok(frame.frequency > 14_074_000)
  assert.equal(frame.frequency, frame.state.base.frequency)
})

test('combined: the lever moves the base, the bar adds its offset, within the limits', () => {
  const state = {axis: 'both' as const, base: {frequency: 7_195_000, carry: 0}}
  const input = {dx: -150, dy: 20, reach: {left: 150, right: 600}, mode: 'USB', limits: {lower: 7_000_000, upper: 7_200_000}}
  const frame = dragFrame(state, input, 1)
  assert.ok(frame.state.base.frequency > 7_195_000)
  assert.equal(frame.frequency, frame.state.base.frequency - 1_380)
  const up = dragFrame(state, {...input, dx: 600}, 1)
  assert.equal(up.frequency, 7_200_000)
})

test('no axis yet: nothing moves', () => {
  const state = {axis: null, base: {frequency: 14_074_000, carry: 0}}
  const frame = dragFrame(state, {dx: 5, dy: 5, reach: {left: 150, right: 150}, mode: 'USB', limits: null}, 1)
  assert.equal(frame.frequency, 14_074_000)
})

test('the offsets read with their sign', () => {
  assert.equal(formatOffset(0), '0 Hz')
  assert.equal(formatOffset(1_230), '+1.23 kHz')
  assert.equal(formatOffset(-200), '−200 Hz')
  assert.equal(formatOffset(12_500), '+12.5 kHz')
  assert.equal(formatOffset(-200_000), '−200 kHz')
})
