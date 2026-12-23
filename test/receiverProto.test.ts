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
import {create} from '@bufbuild/protobuf'
import {RigCapabilitiesMessageSchema, RigFunction, RigLevel} from '@ham-qsp/proto-files'
import {
  functionOfReceiverFunction,
  levelOfReceiverControl,
  mapReceiverCapabilities,
  receiverControlOfLevel,
  receiverFunctionOfFunction,
} from '../src/rig/receiverProto.ts'

test('the levels of the rig and the badges match both ways', () => {
  const pairs = [
    [RigLevel.NOISE_REDUCTION, 'nr'], [RigLevel.NOISE_BLANKER, 'nb'], [RigLevel.PREAMP, 'pre'],
    [RigLevel.ATTENUATOR, 'att'], [RigLevel.RF_GAIN, 'rf'], [RigLevel.SQUELCH, 'sql'],
  ] as const
  for (const [level, control] of pairs) {
    assert.equal(receiverControlOfLevel(level), control)
    assert.equal(levelOfReceiverControl(control), level)
  }
  assert.equal(receiverControlOfLevel(RigLevel.UNSPECIFIED), undefined)
})

test('the functions of the rig and the badges match both ways', () => {
  assert.equal(receiverFunctionOfFunction(RigFunction.NOISE_REDUCTION), 'nr')
  assert.equal(functionOfReceiverFunction('nb'), RigFunction.NOISE_BLANKER)
  assert.equal(receiverFunctionOfFunction(RigFunction.UNSPECIFIED), undefined)
})

test('the capabilities carry the attenuator values and the levels', () => {
  const capabilities = create(RigCapabilitiesMessageSchema, {
    attenuatorDb: [6, 12],
    preampDb: [10],
    levels: [
      {level: RigLevel.ATTENUATOR, readable: true, settable: true, min: 0, max: 12, step: 0},
      {level: RigLevel.RF_GAIN, readable: true, settable: true, min: 0, max: 1, step: 0.01},
    ],
    functions: [{function: RigFunction.NOISE_BLANKER, readable: true, settable: false}],
  })
  const receiver = mapReceiverCapabilities(capabilities)
  assert.deepEqual(receiver.attenuatorDb, [6, 12])
  assert.deepEqual(receiver.preampDb, [10])
  assert.equal(receiver.levels.att?.max, 12)
  assert.equal(receiver.levels.rf?.step, 0.01)
  assert.deepEqual(receiver.functions.nb, {readable: true, settable: false})
})
