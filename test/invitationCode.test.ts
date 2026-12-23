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
import {clearInvitationCode, readInvitationCode} from '../src/utils/invitationCode.ts'

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

test('reads the code of the query and keeps it', () => {
  const storage = fakeStorage()
  assert.equal(readInvitationCode('?code=abc', storage), 'abc')
  assert.equal(storage.getItem('qsp-invitation'), 'abc')
})

test('without code in the query, reads the stored one', () => {
  assert.equal(readInvitationCode('', fakeStorage({'qsp-invitation': 'stored'})), 'stored')
})

test('the code of the query replaces the stored one', () => {
  const storage = fakeStorage({'qsp-invitation': 'old'})
  assert.equal(readInvitationCode('?code=new', storage), 'new')
  assert.equal(storage.getItem('qsp-invitation'), 'new')
})

test('an empty query and storage give null', () => {
  assert.equal(readInvitationCode('', fakeStorage()), null)
  assert.equal(readInvitationCode('?code=', fakeStorage()), null)
})

test('clearInvitationCode forgets the code', () => {
  const storage = fakeStorage({'qsp-invitation': 'abc'})
  clearInvitationCode(storage)
  assert.equal(readInvitationCode('', storage), null)
})

const throwingStorage = {
  getItem: (): string | null => { throw new Error('blocked') },
  setItem: (): void => { throw new Error('blocked') },
  removeItem: (): void => { throw new Error('blocked') },
}

test('an unavailable storage still gives the code of the query', () => {
  assert.equal(readInvitationCode('?code=abc', throwingStorage), 'abc')
})

test('an unavailable storage without code in the query gives null', () => {
  assert.equal(readInvitationCode('', throwingStorage), null)
})

test('clearInvitationCode does not throw when the storage is unavailable', () => {
  assert.doesNotThrow(() => clearInvitationCode(throwingStorage))
})
