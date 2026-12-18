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
  developmentVersion,
  dockerTag,
  nextPatch,
  parseDescribe,
  snapshotVersion,
} from '../build/appVersion.ts'

test('git describe gives the release, the commits since, the commit and the changes', () => {
  assert.deepEqual(parseDescribe('v0.4.0-13-g873e957-dirty\n'), {release: '0.4.0', ahead: 13, commit: '873e957', dirty: true})
  assert.deepEqual(parseDescribe('v0.4.0-0-g873e957'), {release: '0.4.0', ahead: 0, commit: '873e957', dirty: false})
  assert.deepEqual(parseDescribe('v1.0.0-rc.1-2-gabc1234'), {release: '1.0.0-rc.1', ahead: 2, commit: 'abc1234', dirty: false})
  assert.deepEqual(parseDescribe('873e957'), {release: null, ahead: 0, commit: '873e957', dirty: false})
  assert.equal(parseDescribe('not a describe'), null)
})

test('the next patch comes after the release and before the next one', () => {
  assert.equal(nextPatch('0.4.0'), '0.4.1')
  assert.equal(nextPatch('1.0.0-rc.1'), '1.0.0')
})

test('a build on the tag of a release is the release', () => {
  assert.equal(developmentVersion(parseDescribe('v0.4.0-0-g873e957')), '0.4.0')
})

test('a development build tells the commits since the release, the commit and the changes', () => {
  assert.equal(developmentVersion(parseDescribe('v0.4.0-13-g873e957')), '0.4.1-dev.13+873e957')
  assert.equal(developmentVersion(parseDescribe('v0.4.0-13-g873e957-dirty')), '0.4.1-dev.13+873e957.dirty')
  assert.equal(developmentVersion(parseDescribe('v0.4.0-0-g873e957-dirty')), '0.4.1-dev.0+873e957.dirty')
  assert.equal(developmentVersion(parseDescribe('873e957')), '0.0.0-dev.0+873e957')
  assert.equal(developmentVersion(null), '0.0.0-dev')
})

test('a snapshot tells the run and the commit, and its Docker tag has no plus', () => {
  const version = snapshotVersion(parseDescribe('v0.4.0-13-g873e957')!, 42)
  assert.equal(version, '0.4.1-snapshot.42+873e957')
  assert.equal(dockerTag(version), '0.4.1-snapshot.42-873e957')
})
