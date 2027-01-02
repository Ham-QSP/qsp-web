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

import {describe, expect, it} from 'vitest'
import {microphoneLevelPercent} from '@/preferences/microphoneLevel'

const samples = (db: number) => new Float32Array(1024).fill(10 ** (db / 20))

describe('microphoneLevelPercent', () => {
  it('is empty without sound, and for the noise of a quiet room', () => {
    expect(microphoneLevelPercent(new Float32Array(1024))).toBe(0)
    expect(microphoneLevelPercent(samples(-60))).toBe(0)
    expect(microphoneLevelPercent(samples(-80))).toBe(0)
  })

  it('shows clearly a voice that the browser does not amplify', () => {
    expect(microphoneLevelPercent(samples(-42))).toBe(33)
    expect(microphoneLevelPercent(samples(-33))).toBe(50)
  })

  it('is full for a very loud voice, never more', () => {
    expect(microphoneLevelPercent(samples(-6))).toBe(100)
    expect(microphoneLevelPercent(samples(0))).toBe(100)
  })
})
