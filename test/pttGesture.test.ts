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

import {beforeEach, expect, test} from 'vitest'
import {PttGesture, SHORT_PRESS_MS} from '@/rig/pttGesture'

let gesture: PttGesture

beforeEach(() => {
  gesture = new PttGesture()
})

test('a short press latches the transmission, and the next press stops it', () => {
  expect(gesture.press(1000)).toBe('start')
  expect(gesture.release(1000 + SHORT_PRESS_MS - 1)).toBeNull()
  expect(gesture.press(5000)).toBe('stop')
  expect(gesture.release(5050)).toBeNull()
  expect(gesture.press(6000)).toBe('start')
})

test('a long press stops when it is released', () => {
  expect(gesture.press(1000)).toBe('start')
  expect(gesture.release(1000 + SHORT_PRESS_MS)).toBe('stop')
  expect(gesture.press(5000)).toBe('start')
})

test('an interrupted hold stops, even a short one', () => {
  gesture.press(1000)
  expect(gesture.cancel()).toBe('stop')
  expect(gesture.release(1100)).toBeNull()
})

test('an interruption leaves a latched transmission alone', () => {
  gesture.press(1000)
  gesture.release(1100)
  expect(gesture.cancel()).toBeNull()
  expect(gesture.press(5000)).toBe('stop')
})

test('nothing comes from the release of a hold the agent has cut', () => {
  gesture.press(1000)
  gesture.ended()
  expect(gesture.release(9000)).toBeNull()
  expect(gesture.cancel()).toBeNull()
  expect(gesture.press(10_000)).toBe('start')
})

test('a latched transmission the agent has cut starts again at the next press only', () => {
  gesture.press(1000)
  gesture.release(1100)
  gesture.ended()
  expect(gesture.press(5000)).toBe('start')
})

test('a press during a hold, whose release was lost, stops', () => {
  gesture.press(1000)
  expect(gesture.press(5000)).toBe('stop')
  expect(gesture.release(9000)).toBeNull()
})

test('a release or an interruption alone does nothing', () => {
  expect(gesture.release(1000)).toBeNull()
  expect(gesture.cancel()).toBeNull()
})
