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
import {DEFAULT_DOC_URL, docUrl} from '../src/home/docs.ts'

test('the documentation is at doc.qspradio.top by default', () => {
  assert.equal(DEFAULT_DOC_URL, 'https://doc.qspradio.top')
  assert.equal(docUrl(undefined), 'https://doc.qspradio.top/')
  assert.equal(docUrl(''), 'https://doc.qspradio.top/')
})

test('a page is joined to the documentation url with a single slash', () => {
  const page = 'getting-started/install-agent.html'
  assert.equal(docUrl('https://doc.example.org', page), 'https://doc.example.org/getting-started/install-agent.html')
  assert.equal(docUrl('https://doc.example.org/', page), 'https://doc.example.org/getting-started/install-agent.html')
  assert.equal(docUrl('https://doc.example.org/', '/' + page), 'https://doc.example.org/getting-started/install-agent.html')
})

test('the documentation can live under a path', () => {
  assert.equal(docUrl('https://example.org/docs', 'advanced/self-hosting.html'), 'https://example.org/docs/advanced/self-hosting.html')
})
