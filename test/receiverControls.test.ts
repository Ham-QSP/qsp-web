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
  availableControls,
  badgeText,
  formatLevel,
  isActive,
  levelRatio,
  NO_RECEIVER_CAPABILITIES,
  rememberedLevel,
  dbChoices,
  RECEIVER_CONTROLS,
  type ReceiverCapabilities,
  showsLevelBar,
  snapLevel,
  toggleCommand,
} from '../src/rig/receiverControls.ts'

const level = {readable: true, settable: true, min: 0, max: 1, step: 0.1}
const full: ReceiverCapabilities = {
  levels: {
    nr: level, nb: level, pre: {readable: true, settable: true, min: 0, max: 20, step: 0},
    att: {readable: true, settable: true, min: 0, max: 18, step: 0}, rf: level, sql: level,
  },
  functions: {nr: {readable: true, settable: true}, nb: {readable: true, settable: true}},
  preampDb: [20, 10],
  attenuatorDb: [18, 6, 12],
}
const empty = {levels: {}, functions: {}}

test('the badges are the controls the rig can set', () => {
  assert.deepEqual(availableControls(full), ['nr', 'nb', 'pre', 'att', 'rf', 'sql'])
  assert.deepEqual(availableControls(NO_RECEIVER_CAPABILITIES), [])
  const onlyNoise = {...full, preampDb: [], attenuatorDb: [], levels: {nr: level, nb: level}}
  assert.deepEqual(availableControls(onlyNoise), ['nr', 'nb'])
  assert.deepEqual(availableControls({...full, preampDb: []}), ['nr', 'nb', 'att', 'rf', 'sql'])
  const levelOnly = {levels: {nb: level}, functions: {}, preampDb: [], attenuatorDb: []}
  assert.deepEqual(availableControls(levelOnly), ['nb'])
  const readOnly = {levels: {nr: {...level, settable: false}}, functions: {nr: {readable: true, settable: false}}, preampDb: [], attenuatorDb: []}
  assert.deepEqual(availableControls(readOnly), [])
})

test('NR and NB follow their function, the preamplifier its gain', () => {
  assert.equal(isActive('nr', full, {levels: {nr: 0.8}, functions: {nr: false}}), false)
  assert.equal(isActive('nr', full, {levels: {}, functions: {nr: true}}), true)
  assert.equal(isActive('pre', full, {levels: {pre: 10}, functions: {}}), true)
  assert.equal(isActive('pre', full, empty), false)
})

test('without a function, a level above 0 is on', () => {
  const levelOnly = {levels: {nb: level}, functions: {}, preampDb: [], attenuatorDb: []}
  assert.equal(isActive('nb', levelOnly, {levels: {nb: 0.3}, functions: {}}), true)
  assert.equal(isActive('nb', levelOnly, {levels: {nb: 0}, functions: {}}), false)
})

test('the level within the range of the rig', () => {
  assert.equal(levelRatio('nr', full, {levels: {nr: 0.5}, functions: {}}), 0.5)
  assert.equal(levelRatio('nr', full, empty), null)
  const range = {...full, levels: {nr: {...level, min: 0, max: 15}}}
  assert.equal(levelRatio('nr', range, {levels: {nr: 3}, functions: {}}), 0.2)
})

test('the badge of the preamplifier shows its gain', () => {
  assert.equal(badgeText('nr', full, empty), 'NR')
  assert.equal(badgeText('pre', full, empty), 'PRE')
  assert.equal(badgeText('pre', full, {levels: {pre: 20}, functions: {}}), 'P20')
})

test('the choices of the preamplifier start with off', () => {
  assert.deepEqual(dbChoices([20, 10]), [0, 10, 20])
  assert.deepEqual(dbChoices([]), [0])
})

test('a level is rounded to the step of the rig', () => {
  assert.equal(snapLevel(0.44, level), 0.4)
  assert.equal(snapLevel(0.46, level), 0.5)
  assert.equal(snapLevel(1.4, level), 1)
  assert.equal(snapLevel(0.333, {...level, step: 0}), 0.333)
})

test('a tap switches the function', () => {
  assert.deepEqual(toggleCommand('nr', full, empty, {}), {kind: 'function', control: 'nr', enabled: true})
  assert.deepEqual(toggleCommand('nr', full, {levels: {}, functions: {nr: true}}, {}), {kind: 'function', control: 'nr', enabled: false})
})

test('a tap on the preamplifier: off, or back to the last gain', () => {
  assert.deepEqual(toggleCommand('pre', full, empty, {}), {kind: 'level', control: 'pre', value: 10})
  assert.deepEqual(toggleCommand('pre', full, empty, {pre: 20}), {kind: 'level', control: 'pre', value: 20})
  assert.deepEqual(toggleCommand('pre', full, {levels: {pre: 20}, functions: {}}, {}), {kind: 'level', control: 'pre', value: 0})
})

test('without a function, a tap sets the level to 0 or back', () => {
  const levelOnly = {levels: {nb: level}, functions: {}, preampDb: [], attenuatorDb: []}
  assert.deepEqual(toggleCommand('nb', levelOnly, {levels: {nb: 0.7}, functions: {}}, {}), {kind: 'level', control: 'nb', value: 0})
  assert.deepEqual(toggleCommand('nb', levelOnly, {levels: {nb: 0}, functions: {}}, {nb: 0.7}), {kind: 'level', control: 'nb', value: 0.7})
  assert.deepEqual(toggleCommand('nb', levelOnly, {levels: {nb: 0}, functions: {}}, {}), {kind: 'level', control: 'nb', value: 0.5})
})

test('the levels read in %', () => {
  assert.equal(formatLevel(0.42), '42 %')
  assert.equal(formatLevel(1), '100 %')
})

test('the attenuator, the RF gain and the squelch are badges, after the preamplifier', () => {
  assert.deepEqual(availableControls({...full, attenuatorDb: []}), ['nr', 'nb', 'pre', 'rf', 'sql'])
  assert.deepEqual(RECEIVER_CONTROLS, ['nr', 'nb', 'pre', 'att', 'rf', 'sql'])
})

test('the badge of the attenuator shows its value', () => {
  assert.equal(badgeText('att', full, {levels: {att: 12}, functions: {}}), 'A12')
  assert.equal(badgeText('att', full, {levels: {att: 0}, functions: {}}), 'ATT')
  assert.deepEqual(dbChoices(full.attenuatorDb), [0, 6, 12, 18])
})

test('the RF gain is on when it is reduced', () => {
  assert.equal(isActive('rf', full, {levels: {rf: 0.4}, functions: {}}), true)
  assert.equal(isActive('rf', full, {levels: {rf: 1}, functions: {}}), false)
  assert.equal(isActive('rf', full, empty), false)
})

test('a tap on the attenuator: off, or back to the last value', () => {
  assert.deepEqual(toggleCommand('att', full, empty, {}), {kind: 'level', control: 'att', value: 6})
  assert.deepEqual(toggleCommand('att', full, empty, {att: 18}), {kind: 'level', control: 'att', value: 18})
  assert.deepEqual(toggleCommand('att', full, {levels: {att: 12}, functions: {}}, {}), {kind: 'level', control: 'att', value: 0})
})

test('a tap on the RF gain: full gain, or back to the last reduced gain', () => {
  assert.deepEqual(toggleCommand('rf', full, {levels: {rf: 0.3}, functions: {}}, {}), {kind: 'level', control: 'rf', value: 1})
  assert.deepEqual(toggleCommand('rf', full, {levels: {rf: 1}, functions: {}}, {rf: 0.3}), {kind: 'level', control: 'rf', value: 0.3})
  assert.deepEqual(toggleCommand('rf', full, {levels: {rf: 1}, functions: {}}, {}), {kind: 'level', control: 'rf', value: 0.5})
  assert.deepEqual(toggleCommand('rf', full, empty, {}), {kind: 'level', control: 'rf', value: 0.5})
})

test('a tap on the squelch: open, or back to the last level', () => {
  assert.deepEqual(toggleCommand('sql', full, {levels: {sql: 0.4}, functions: {}}, {}), {kind: 'level', control: 'sql', value: 0})
  assert.deepEqual(toggleCommand('sql', full, {levels: {sql: 0}, functions: {}}, {sql: 0.4}), {kind: 'level', control: 'sql', value: 0.4})
})

test('no level bar on the preamplifier and the attenuator', () => {
  assert.deepEqual(RECEIVER_CONTROLS.filter(showsLevelBar), ['nr', 'nb', 'rf', 'sql'])
})

test('a level worth coming back to: above 0, and for the RF gain below full', () => {
  assert.equal(rememberedLevel('nr', full, 0.5), true)
  assert.equal(rememberedLevel('nr', full, 0), false)
  assert.equal(rememberedLevel('rf', full, 0.4), true)
  assert.equal(rememberedLevel('rf', full, 1), false)
  assert.equal(rememberedLevel('rf', full, 0), false)
})
