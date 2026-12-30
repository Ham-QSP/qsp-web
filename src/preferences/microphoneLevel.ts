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

/** Below, the bar is empty: the noise of a quiet room. */
const SILENCE_DB = -60
/** A voice rarely goes above: the bar is full. */
const FULL_DB = -6

/**
 * How much of the level bar these samples fill, from 0 to 100. In decibels, as the ear hears: a voice that the browser
 * does not amplify is often below 5 % of the full scale, and would hardly show on a linear bar.
 */
export function microphoneLevelPercent(samples: Float32Array): number {
  const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
  const ratio = (20 * Math.log10(rms) - SILENCE_DB) / (FULL_DB - SILENCE_DB)
  return Math.round(100 * Math.min(1, Math.max(0, ratio)))
}
