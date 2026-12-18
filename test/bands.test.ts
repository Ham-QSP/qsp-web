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
import {bandAt, bandBadgeText, HAM_BANDS, receivableBands} from '../src/rig/bands.ts'

test('the band of a frequency', () => {
  assert.equal(bandAt(14_074_000)?.name, '20m')
  assert.equal(bandAt(7_000_000)?.name, '40m')
  assert.equal(bandAt(145_500_000)?.name, '2m')
  assert.equal(bandAt(432_100_000)?.name, '70cm')
})

test('outside the amateur bands there is no band, and the badge says BAND', () => {
  assert.equal(bandAt(9_500_000), null)
  assert.equal(bandBadgeText(bandAt(9_500_000)), 'BAND')
  assert.equal(bandBadgeText(bandAt(21_074_000)), '15m')
})

test('the codes follow the Band enum of the protocol', () => {
  assert.deepEqual(HAM_BANDS.map((band) => band.code), HAM_BANDS.map((_, index) => index + 1))
})

test('only the bands the transceiver receives are offered', () => {
  const hf = [{lowerFrequencyHz: 30_000n, upperFrequencyHz: 60_000_000n}]
  const names = receivableBands(hf).map((band) => band.name)
  assert.deepEqual(names, ['2200m', '600m', '160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m'])
  const vuhf = [{lowerFrequencyHz: 144_000_000n, upperFrequencyHz: 146_000_000n}, {lowerFrequencyHz: 430_000_000n, upperFrequencyHz: 440_000_000n}]
  assert.deepEqual(receivableBands(vuhf).map((band) => band.name), ['2m', '70cm'])
})

test('with no range known every band is offered', () => {
  assert.equal(receivableBands([]).length, HAM_BANDS.length)
})
