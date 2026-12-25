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

import {test} from 'vitest'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'

// Paths from the root of the project, where the tests run
const read = (path: string) => readFileSync(path, 'utf8')

test('every icon of the page and of the manifest is served', () => {
  const links = [...read('index.html').matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="\/([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(links, ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'manifest.json'])
  const icons: {src: string}[] = JSON.parse(read('public/manifest.json')).icons
  for (const file of [...links, ...icons.map((icon) => icon.src.slice(1))]) assert.ok(existsSync(`public/${file}`), file)
})
