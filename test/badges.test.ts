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

import {beforeEach, describe, expect, test} from 'vitest'
import {drawFilterBadge} from '@/rig/filterBadge'
import {drawReceiverBadge, type ReceiverBadgeStyle} from '@/rig/receiverBadge'
import {nextBadgeChange, transmitBadge} from '@/rig/transmitBadge'
import type {TransmitStatus} from '@/rig/transmitControls'
import {installPath2D, recordingContext} from './support/canvas'

const layout = {left: 10, top: 20, width: 34, height: 22}
const style: ReceiverBadgeStyle = {
  text: 'NR', active: true, ratio: null, dimmed: false, color: 'blue', activeTextColor: 'white', fontFamily: 'mono',
}

beforeEach(installPath2D)

function badge(patch: Partial<ReceiverBadgeStyle> = {}) {
  const {context, calls} = recordingContext()
  drawReceiverBadge(context, layout, {...style, ...patch})
  const named = (name: string) => calls.filter((call) => call.name === name)
  return {named, text: named('fillText')[0]}
}

test('an active badge is filled, an inactive one is outlined', () => {
  const active = badge()
  expect(active.named('fill')).toHaveLength(1)
  expect(active.named('stroke')).toHaveLength(0)
  expect(active.text).toMatchObject({args: ['NR', 27, 31], fillStyle: 'white'})
  const inactive = badge({active: false})
  expect(inactive.named('fill')).toHaveLength(0)
  expect(inactive.named('stroke')).toHaveLength(1)
  expect(inactive.text).toMatchObject({fillStyle: 'blue'})
})

test('the level bar is as long as the level, and the text makes room for it', () => {
  const drawn = badge({ratio: 0.5})
  expect(drawn.named('fillRect').map((call) => call.args)).toEqual([[15, 36, 24, 2], [15, 36, 12, 2]])
  expect(drawn.text.args).toEqual(['NR', 27, 29])
})

test.each([
  ['off', {active: false, ratio: 0.5}],
  ['without a level', {ratio: null}],
])('a badge %s has no bar', (_, patch) => {
  expect(badge(patch).named('fillRect')).toHaveLength(0)
})

describe('the level in segments', () => {
  const power = (ratio: number | null, width = 53, patch: Partial<ReceiverBadgeStyle> = {}) => {
    const {context, calls} = recordingContext()
    drawReceiverBadge(context, {...layout, width}, {
      ...style, text: 'PWR', active: false, color: 'amber', segments: {hotColor: 'red'}, ratio, ...patch,
    })
    const drawn = calls.filter((call) => call.name === 'fillRect')
    const amber = drawn.filter((call) => call.fillStyle === 'amber')
    return {
      text: calls.find((call) => call.name === 'fillText')!,
      amber,
      lit: amber.filter((call) => call.globalAlpha === 1).length,
      red: drawn.filter((call) => call.fillStyle === 'red'),
    }
  }

  test.each([[0, 0], [0.01, 1], [0.1, 1], [0.5, 5], [0.94, 9], [1, 10]])('at %d, %i of 10 are lit', (ratio, lit) => {
    const drawn = power(ratio)
    expect(drawn.amber).toHaveLength(10)
    expect(drawn.lit).toBe(lit)
  })

  test('a narrow badge has 7', () => {
    expect(power(1, 39).amber).toHaveLength(7)
    expect(power(0.5, 39).lit).toBe(4)
  })

  test.each([31, 39, 53])('at %i px they stay between the sides, 4 px high under the text', (width) => {
    const {amber, text} = power(1, width)
    const boxes = amber.map((call) => call.args as number[])
    expect(boxes[0][0]).toBe(layout.left + 5)
    const [left, , last] = boxes.at(-1)!
    expect(left + last).toBeCloseTo(layout.left + width - 5)
    boxes.slice(1).forEach(([start], index) => expect(start - boxes[index][0] - boxes[index][2]).toBeCloseTo(1))
    for (const [, top, , height] of boxes) expect([top, height]).toEqual([layout.top + 22 - 7, 4])
    expect(text.args[2]).toBe(layout.top + 11 - 3)
  })

  test('they turn red over the half only, more and more', () => {
    expect(power(0.5).red).toEqual([])
    const alphas = power(1).red.map((call) => call.globalAlpha)
    expect(alphas).toHaveLength(5)
    expect(alphas).toEqual([...alphas].sort())
    expect(alphas.at(-1)).toBeCloseTo(0.9)
  })

  test('an unknown level shows the name alone, in the middle', () => {
    const {amber, text} = power(null)
    expect(amber).toEqual([])
    expect(text.args[2]).toBe(layout.top + 11)
  })

  test('they are lighter in a dimmed badge', () => {
    const {amber, red} = power(1, 53, {dimmed: true})
    expect(amber.map((call) => call.globalAlpha)).toEqual(Array(10).fill(0.6))
    expect(red.at(-1)!.globalAlpha).toBeCloseTo(0.9 * 0.6)
  })
})

test('a dimmed badge is lighter', () => {
  const drawn = badge({dimmed: true, ratio: 1})
  expect(drawn.text.globalAlpha).toBe(0.6)
  expect(drawn.named('fillRect').map((call) => call.globalAlpha)).toEqual([0.6 * 0.35, 0.6])
})

test('a dimmed badge can keep its text readable', () => {
  const drawn = badge({dimmed: true, dimmedTextColor: 'pale'})
  expect(drawn.named('fill')[0].globalAlpha).toBe(0.6)
  expect(drawn.text).toMatchObject({fillStyle: 'pale', globalAlpha: 1})
})

test('the filter badge shows its curve and its width', () => {
  const {context, calls} = recordingContext()
  drawFilterBadge(context, {left: 0, top: 0, width: 110, height: 26}, {text: '2.4k', ratio: 0.5, dimmed: false, color: 'blue', fontFamily: 'mono'})
  expect(calls.find((call) => call.name === 'fillText')?.globalAlpha).toBe(1)
  const names = calls.map((call) => call.name)
  expect(names.filter((name) => name === 'stroke')).toHaveLength(2) // the frame and the curve
  expect(names).toContain('fill')
  expect(calls.find((call) => call.name === 'fillText')?.args).toEqual(['2.4k', 71, 13])
})

test('a dimmed filter badge is lighter, its curve too', () => {
  const {context, calls} = recordingContext()
  drawFilterBadge(context, {left: 0, top: 0, width: 110, height: 26}, {text: '2.4k', ratio: 0.5, dimmed: true, color: 'blue', fontFamily: 'mono'})
  const alphas = (name: string) => calls.filter((call) => call.name === name).map((call) => call.globalAlpha)
  expect(alphas('stroke')).toEqual([0.6, 0.6])
  expect(alphas('fill')).toEqual([0.6 * 0.25])
  expect(alphas('fillText')).toEqual([0.6])
})

describe('the TX badge', () => {
  const limit = {timeLimitSeconds: 180}
  const SINCE = 1_000_000
  const status = (patch: Partial<TransmitStatus> = {}): TransmitStatus => (
    {activity: 'transmit', own: true, end: null, since: SINCE, ...patch}
  )
  const after = (seconds: number) => SINCE + seconds * 1000

  test('at receive it is an outline', () => {
    expect(transmitBadge(status({activity: 'receive', own: false, since: null}), limit, SINCE)).toEqual({text: 'TX', filled: false, dimmed: false})
  })

  test('on the air it is filled, and dimmed when another client transmits', () => {
    expect(transmitBadge(status(), limit, SINCE)).toEqual({text: 'TX', filled: true, dimmed: false})
    expect(transmitBadge(status({own: false}), limit, SINCE)).toEqual({text: 'TX', filled: true, dimmed: true})
  })

  test('while its state is unknown it is dimmed, and nothing is counted', () => {
    expect(transmitBadge(status(), limit, after(170), true)).toEqual({text: 'TX', filled: true, dimmed: true})
    expect(transmitBadge(status({activity: 'tune'}), limit, after(1), true)).toEqual({text: 'TUNE', filled: true, dimmed: true})
    expect(nextBadgeChange(status(), limit, after(170), true)).toBeNull()
  })

  test('a tuning is told by its text, without a countdown', () => {
    expect(transmitBadge(status({activity: 'tune'}), limit, after(170))).toEqual({text: 'TUNE', filled: true, dimmed: false})
  })

  test.each([[149.9, 'TX'], [150, 'TX 30'], [150.5, 'TX 30'], [151, 'TX 29'], [179.5, 'TX 1'], [181, 'TX 0']])(
    'after %d s of 180 it says %s', (seconds, text) => {
      expect(transmitBadge(status(), limit, after(seconds)).text).toBe(text)
    })

  test('nothing is counted for another client: this one may not know when it started', () => {
    expect(transmitBadge(status({own: false}), limit, after(170)).text).toBe('TX')
    expect(nextBadgeChange(status({own: false}), limit, after(0))).toBeNull()
  })

  test.each([null, {timeLimitSeconds: 0}])('without a time limit (%o) nothing is counted', (capability) => {
    expect(transmitBadge(status(), capability, after(170)).text).toBe('TX')
    expect(nextBadgeChange(status(), capability, after(0))).toBeNull()
  })

  test('it changes when the last 30 seconds start, then each second until the limit', () => {
    expect(nextBadgeChange(status(), limit, after(0))).toBe(150_000)
    expect(nextBadgeChange(status(), limit, after(150))).toBe(1000)
    expect(nextBadgeChange(status(), limit, after(150.4))).toBe(600)
    expect(nextBadgeChange(status(), limit, after(180))).toBeNull()
  })

  test.each([{activity: 'receive', since: null}, {activity: 'tune'}] as const)('%o does not change with time', (patch) => {
    expect(nextBadgeChange(status(patch), limit, after(0))).toBeNull()
  })
})
