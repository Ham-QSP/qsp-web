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
  mergeKnownOutputs, outputLabel, parseStoredPreferences, pickOutput, presentOutputs, recordChoice,
} from '../src/preferences/audioOutputChoice.ts'

test('the most recently chosen present device is used', () =>
  assert.equal(pickOutput(['headset', 'speakers', ''], ['speakers', 'headset']), 'headset'))
test('an unplugged device falls back to the next chosen one', () =>
  assert.equal(pickOutput(['headset', 'speakers', ''], ['speakers']), 'speakers'))
test('the system default is used when no chosen device is present', () =>
  assert.equal(pickOutput(['headset'], ['speakers']), ''))
test('the system default chosen last wins over present devices', () =>
  assert.equal(pickOutput(['', 'headset'], ['headset']), ''))
test('choosing moves the device first without duplicate', () =>
  assert.deepEqual(recordChoice(['speakers', 'headset', ''], 'headset'), ['headset', 'speakers', '']))
test('only real audio outputs are present', () =>
  assert.deepEqual(presentOutputs([
    {kind: 'audiooutput', deviceId: 'default', label: 'Default - Speakers'},
    {kind: 'audiooutput', deviceId: 'communications', label: 'Communications'},
    {kind: 'audiooutput', deviceId: '', label: ''},
    {kind: 'audioinput', deviceId: 'mic', label: 'Mic'},
    {kind: 'audiooutput', deviceId: 'headset', label: 'USB headset'},
  ]), [{deviceId: 'headset', label: 'USB headset'}]))
test('known devices are kept when absent and renamed when seen again', () =>
  assert.deepEqual(
    mergeKnownOutputs([{deviceId: 'headset', label: 'Old'}, {deviceId: 'hdmi', label: 'HDMI'}],
      [{deviceId: 'headset', label: 'USB headset'}, {deviceId: 'speakers', label: 'Speakers'}]),
    [{deviceId: 'headset', label: 'USB headset'}, {deviceId: 'hdmi', label: 'HDMI'}, {deviceId: 'speakers', label: 'Speakers'}]))
test('an empty label does not erase a known name', () =>
  assert.deepEqual(mergeKnownOutputs([{deviceId: 'headset', label: 'USB headset'}], [{deviceId: 'headset', label: ''}]),
    [{deviceId: 'headset', label: 'USB headset'}]))
test('stored preferences round-trip', () => {
  const stored = {knownOutputs: [{deviceId: 'headset', label: 'USB headset'}], outputHistory: ['headset', '']}
  assert.deepEqual(parseStoredPreferences(JSON.stringify({version: 1, ...stored})), stored)
})
for (const raw of [null, '', '{', '"x"', '{"version":2,"knownOutputs":[],"outputHistory":[]}',
  '{"version":1,"knownOutputs":"x","outputHistory":[]}', '{"version":1,"knownOutputs":[{"deviceId":1}],"outputHistory":[]}',
  '{"version":1,"knownOutputs":[],"outputHistory":[3]}']) {
  test(`unusable stored value ${raw} gives empty preferences`, () =>
    assert.deepEqual(parseStoredPreferences(raw), {knownOutputs: [], outputHistory: []}))
}
test('an output that failed is skipped in the pick', () =>
  assert.equal(pickOutput(['headset', 'speakers', ''], ['speakers', 'headset'], ['headset']), 'speakers'))
test('a failed output falls back to the system default when nothing else is chosen', () =>
  assert.equal(pickOutput(['headset'], ['headset'], ['headset']), ''))
test('excluding the system default id does not exclude the default', () =>
  assert.equal(pickOutput([''], [], ['']), ''))
test('the label of a present device is shown', () =>
  assert.equal(outputLabel({deviceId: 'h', label: 'USB headset'}, [{deviceId: 'h', label: 'Old'}]), 'USB headset'))
test('an empty present label falls back to the remembered name', () =>
  assert.equal(outputLabel({deviceId: 'h', label: ''}, [{deviceId: 'h', label: 'USB headset'}]), 'USB headset'))
test('no label anywhere falls back to a generic name', () =>
  assert.equal(outputLabel({deviceId: 'h', label: ''}, []), 'Périphérique audio'))
test('with every present chosen output failed, the system default is picked', () =>
  assert.equal(pickOutput(['A', 'B', ''], ['A', 'B'], ['A', 'B']), ''))
test('one failed output among several falls through to the next', () =>
  assert.equal(pickOutput(['A', 'B', ''], ['A', 'B'], ['A']), 'B'))
