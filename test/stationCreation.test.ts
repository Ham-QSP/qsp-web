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
import {defaultQrz, hasOwnStation, isValidQrz, opensCreatedStation, type Station, withRoles, ownerChoices, matchesOwner} from '../src/components/settings/station/Station.ts'

function station(role: Station['role'], id = role): Station {
  return {id, mainQRZ: 'F4XYZ', description: '', role}
}

test('a user has a station of their own only when they own one', () => {
  assert.equal(hasOwnStation([]), false)
  assert.equal(hasOwnStation([station('MEMBER')]), false)
  assert.equal(hasOwnStation([station('MEMBER', 'a'), station('OWNER', 'b')]), true)
})

test('a station the server gives no role for is not one of their own', () => {
  assert.equal(hasOwnStation([{id: 'a', mainQRZ: 'F4XYZ', description: ''} as Station]), false)
})

test('an indicative is capital letters, digits and underscores, 1 to 20 characters', () => {
  for (const valid of ['F4XYZ', 'F4XYZ_2', 'A', 'A'.repeat(20)]) assert.equal(isValidQrz(valid), true, valid)
  for (const invalid of ['', 'f4xyz', 'F4-XYZ', 'F4 XYZ', 'F4/P', 'A'.repeat(21)]) assert.equal(isValidQrz(invalid), false, invalid)
})

test('the indicative proposed for a user is their name, valid', () => {
  assert.equal(defaultQrz('f4xyz'), 'F4XYZ')
  assert.equal(defaultQrz('jean-luc.dupont'), 'JEAN_LUC_DUPONT')
  assert.equal(defaultQrz('a'.repeat(30)), 'A'.repeat(20))
  assert.equal(defaultQrz(''), '')
  assert.equal(isValidQrz(defaultQrz('jean-luc.dupont')), true)
})

test('the page of a station created is opened only for its owner', () => {
  assert.equal(opensCreatedStation('f4xyz', 'f4xyz'), true)
  assert.equal(opensCreatedStation(' f4xyz ', 'f4xyz'), true)
  // An administrator who creates a station for someone else has no access to it
  assert.equal(opensCreatedStation('bob', 'alice'), false)
  assert.equal(opensCreatedStation('', 'alice'), false)
})

test('a server that sends no role is asked the role of the user on each station', async () => {
  const asked: string[] = []
  const stations = [
    {id: 'a', mainQRZ: 'A', description: ''},
    {id: 'b', mainQRZ: 'B', description: '', role: 'MEMBER'},
    {id: 'c', mainQRZ: 'C', description: ''},
  ] as Station[]

  const result = await withRoles(stations, async (id) => {
    asked.push(id)
    return id === 'a' ? 'OWNER' : 'MEMBER'
  })

  assert.deepEqual(result.map((station) => [station.id, station.role]), [['a', 'OWNER'], ['b', 'MEMBER'], ['c', 'MEMBER']])
  // The role the server sent is kept, and not asked again
  assert.deepEqual(asked.sort(), ['a', 'c'])
  assert.equal(hasOwnStation(result), true)
})

const users = [
  {username: 'F4XYZ', email: 'xavier@example.org'},
  {username: 'F1ABC', email: 'alice@example.org'},
  {username: 'f5def', email: 'Bob@Radio.net'},
]

test('the owners offered are the users, by name, with their email', () => {
  assert.deepEqual(ownerChoices(users), [
    {title: 'F1ABC', subtitle: 'alice@example.org', value: 'F1ABC'},
    {title: 'F4XYZ', subtitle: 'xavier@example.org', value: 'F4XYZ'},
    {title: 'f5def', subtitle: 'Bob@Radio.net', value: 'f5def'},
  ])
  assert.deepEqual(ownerChoices([]), [])
})

test('an owner is found by a part of the name or of the email, whatever the case', () => {
  const [alice, , bob] = ownerChoices(users)
  assert.equal(matchesOwner('', alice), true)
  assert.equal(matchesOwner('f1a', alice), true)
  assert.equal(matchesOwner('ALICE@EX', alice), true)
  assert.equal(matchesOwner('radio', alice), false)
  assert.equal(matchesOwner('radio.NET', bob), true)
  assert.equal(matchesOwner('zzz', bob), false)
})
