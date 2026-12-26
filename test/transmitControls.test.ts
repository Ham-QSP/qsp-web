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

import {describe, expect, test} from 'vitest'
import {RigTransmitEnd} from '@ham-qsp/proto-files'
import {availableTransmitControls, endMessage, type TransmitCapabilities} from '../src/rig/transmitControls.ts'

const settable = {readable: true, settable: true, min: 0, max: 1, step: 0.01}
const full: TransmitCapabilities = {
  allowed: true,
  timeLimitSeconds: 180,
  tune: true,
  levels: {pwr: settable, cmp: settable},
  functions: {cmp: {readable: true, settable: true}, tun: {readable: true, settable: true}},
}

describe('the settings offered', () => {
  test('all of them when the rig has them and the user may transmit', () => {
    expect(availableTransmitControls(full)).toEqual(['pwr', 'mic', 'cmp', 'tun'])
  })

  test('none without capabilities, or when the user may not transmit', () => {
    expect(availableTransmitControls(null)).toEqual([])
    expect(availableTransmitControls({...full, allowed: false})).toEqual([])
  })

  test('the microphone gain is local: it is offered even when the rig has no setting', () => {
    expect(availableTransmitControls({...full, levels: {}, functions: {}, tune: false})).toEqual(['mic'])
  })

  test('a setting the rig cannot set is not offered', () => {
    const capabilities: TransmitCapabilities = {
      ...full,
      levels: {pwr: {...settable, settable: false}},
      functions: {tun: {readable: true, settable: false}},
      tune: false,
    }
    expect(availableTransmitControls(capabilities)).toEqual(['mic'])
  })

  test('the compressor is offered with a level or with a function only', () => {
    expect(availableTransmitControls({...full, levels: {cmp: settable}, functions: {}, tune: false})).toEqual(['mic', 'cmp'])
    expect(availableTransmitControls({...full, levels: {}, functions: {cmp: {readable: false, settable: true}}, tune: false}))
      .toEqual(['mic', 'cmp'])
  })

  test('the tuner is offered with its function, or with a tuning the agent can start', () => {
    expect(availableTransmitControls({...full, levels: {}, functions: {tun: {readable: true, settable: true}}, tune: false}))
      .toEqual(['mic', 'tun'])
    expect(availableTransmitControls({...full, levels: {}, functions: {}, tune: true})).toEqual(['mic', 'tun'])
  })
})

describe('the end of a transmission, in words', () => {
  test('the time limit is told', () => {
    expect(endMessage(RigTransmitEnd.TIME_LIMIT)).toBe('Transmission stopped: time limit reached')
  })

  test.each([RigTransmitEnd.RELEASED, RigTransmitEnd.UNSPECIFIED])('%s says nothing', (end) => {
    expect(endMessage(end)).toBeNull()
  })

  test.each(
    Object.values(RigTransmitEnd).filter((end): end is RigTransmitEnd => typeof end === 'number')
      .filter((end) => end !== RigTransmitEnd.RELEASED && end !== RigTransmitEnd.UNSPECIFIED),
  )('the end %s has a short message', (end) => {
    const message = endMessage(end)
    expect(message).toMatch(/^[A-Z].{5,70}[^.]$/)
  })
})
