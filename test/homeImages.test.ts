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
import {DEFAULT_HOME_IMAGES, homeImageSources} from '../src/home/images.ts'

const avif = {url: '/media/home.avif', type: 'image/avif'}
const webp = {url: '/media/home.webp', type: 'image/webp'}
const jpg = {url: '/media/home.jpg', type: 'image/jpeg'}

test('the default image has an AVIF source and a JPEG fallback', () => {
  const {sources, fallback} = homeImageSources(undefined)
  assert.deepEqual(sources.map((s) => s.type), ['image/avif'])
  assert.equal(fallback.type, 'image/jpeg')
  assert.deepEqual([...sources, fallback], DEFAULT_HOME_IMAGES)
})

test('an empty or missing list uses the default image', () => {
  assert.deepEqual(homeImageSources([]), homeImageSources(undefined))
  assert.deepEqual(homeImageSources(null), homeImageSources(undefined))
})

test('the last image is the fallback and the others are the sources, in order', () => {
  const {sources, fallback} = homeImageSources([avif, webp, jpg])
  assert.deepEqual(sources, [avif, webp])
  assert.deepEqual(fallback, jpg)
})

test('a single image is only a fallback', () => {
  const {sources, fallback} = homeImageSources([jpg])
  assert.deepEqual(sources, [])
  assert.deepEqual(fallback, jpg)
})

test('entries without a url or without an image type are ignored', () => {
  const {sources, fallback} = homeImageSources([
    {url: '', type: 'image/avif'},
    {url: '/media/a.txt', type: 'text/plain'},
    {url: '/media/b.png'} as never,
    avif,
    jpg,
  ])
  assert.deepEqual(sources, [avif])
  assert.deepEqual(fallback, jpg)
})

test('a list with no valid entry uses the default image', () => {
  assert.deepEqual(homeImageSources([{url: '', type: ''}]), homeImageSources(undefined))
})
