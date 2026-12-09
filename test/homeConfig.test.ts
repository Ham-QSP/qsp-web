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
import {homeConfig} from '../src/home/config.ts'
import {howItWorksParts} from '../src/home/content.ts'

const base = {signalingServerPrefix: '', authenticationServerPrefix: '', portalUrl: ''}

test('without configuration the defaults are used', () => {
  const home = homeConfig(base)
  assert.equal(home.docsHome, 'https://doc.qspradio.top/')
  assert.equal(home.selfHosting, 'https://doc.qspradio.top/advanced/self-hosting.html')
  assert.equal(home.image.fallback.type, 'image/jpeg')
})

test('the documentation and the picture of the configuration are used', () => {
  const home = homeConfig({
    ...base,
    docUrl: 'https://doc.example.org',
    homeImages: [{url: '/media/home.avif', type: 'image/avif'}, {url: '/media/home.jpg', type: 'image/jpeg'}],
  })
  assert.equal(home.docsHome, 'https://doc.example.org/')
  assert.equal(home.selfHosting, 'https://doc.example.org/advanced/self-hosting.html')
  assert.deepEqual(home.image.sources, [{url: '/media/home.avif', type: 'image/avif'}])
  assert.equal(home.image.fallback.url, '/media/home.jpg')
})

test('how it works has the agent, the services and the browser', () => {
  assert.deepEqual(howItWorksParts.map((part) => part.title), ['The agent', 'The QSP services', 'Your browser'])
  assert.ok(howItWorksParts.every((part) => part.text.length > 40))
})
