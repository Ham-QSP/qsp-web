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
import {readFileSync} from 'node:fs'
import * as proto from '@ham-qsp/proto-files'

/**
 * The store names the cases of the oneofs of the protocol in strings, which nothing type-checks in CI: a case
 * renamed by a new version of the protocol then silently never matches (or sends an empty message).
 */
test('every case the store names exists in a oneof of the protocol', () => {
  const known = new Set<string>()
  for (const value of Object.values(proto)) {
    const schema = value as {oneofs?: {fields: {localName: string}[]}[]}
    if (!Array.isArray(schema?.oneofs)) continue
    for (const oneof of schema.oneofs) for (const field of oneof.fields) known.add(field.localName)
  }
  assert.ok(known.has('transceiver'), 'the oneofs of the protocol were found')

  const source = readFileSync(new URL('../src/stores/agentControl.ts', import.meta.url), 'utf8')
  const used = [...source.matchAll(/(?:case: |\.case === )"(\w+)"/g)].map((match) => match[1])
  assert.ok(used.length > 5, 'the cases of the store were found')
  const unknown = used.filter((name) => !known.has(name))
  assert.deepEqual(unknown, [])
})
