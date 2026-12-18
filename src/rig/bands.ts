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

/**
 * The amateur radio bands: their limits, to tell the band of the frequency on the display, and to offer the bands
 * the transceiver can receive on.
 */

/** A band, by its name as the radio amateurs say it. */
export interface HamBand {
  name: string
  /** The value of the band in the protocol (`Band` of trx_control.proto). */
  code: number
  lowerHz: number
  upperHz: number
}

const MHZ = 1_000_000
const KHZ = 1_000

/** The widest limits of the three IARU regions, so that a band shows wherever the station is. */
export const HAM_BANDS: readonly HamBand[] = [
  {name: '2200m', code: 1, lowerHz: 135.7 * KHZ, upperHz: 137.8 * KHZ},
  {name: '600m', code: 2, lowerHz: 472 * KHZ, upperHz: 479 * KHZ},
  {name: '160m', code: 3, lowerHz: 1.8 * MHZ, upperHz: 2 * MHZ},
  {name: '80m', code: 4, lowerHz: 3.5 * MHZ, upperHz: 4 * MHZ},
  {name: '60m', code: 5, lowerHz: 5.25 * MHZ, upperHz: 5.45 * MHZ},
  {name: '40m', code: 6, lowerHz: 7 * MHZ, upperHz: 7.3 * MHZ},
  {name: '30m', code: 7, lowerHz: 10.1 * MHZ, upperHz: 10.15 * MHZ},
  {name: '20m', code: 8, lowerHz: 14 * MHZ, upperHz: 14.35 * MHZ},
  {name: '17m', code: 9, lowerHz: 18.068 * MHZ, upperHz: 18.168 * MHZ},
  {name: '15m', code: 10, lowerHz: 21 * MHZ, upperHz: 21.45 * MHZ},
  {name: '12m', code: 11, lowerHz: 24.89 * MHZ, upperHz: 24.99 * MHZ},
  {name: '10m', code: 12, lowerHz: 28 * MHZ, upperHz: 29.7 * MHZ},
  {name: '6m', code: 13, lowerHz: 50 * MHZ, upperHz: 54 * MHZ},
  {name: '4m', code: 14, lowerHz: 70 * MHZ, upperHz: 70.5 * MHZ},
  {name: '2m', code: 15, lowerHz: 144 * MHZ, upperHz: 148 * MHZ},
  {name: '1.25m', code: 16, lowerHz: 222 * MHZ, upperHz: 225 * MHZ},
  {name: '70cm', code: 17, lowerHz: 420 * MHZ, upperHz: 450 * MHZ},
  {name: '33cm', code: 18, lowerHz: 902 * MHZ, upperHz: 928 * MHZ},
  {name: '23cm', code: 19, lowerHz: 1240 * MHZ, upperHz: 1300 * MHZ},
  {name: '13cm', code: 20, lowerHz: 2300 * MHZ, upperHz: 2450 * MHZ},
  {name: '9cm', code: 21, lowerHz: 3300 * MHZ, upperHz: 3500 * MHZ},
  {name: '5cm', code: 22, lowerHz: 5650 * MHZ, upperHz: 5925 * MHZ},
  {name: '3cm', code: 23, lowerHz: 10_000 * MHZ, upperHz: 10_500 * MHZ},
  {name: '12mm', code: 24, lowerHz: 24_000 * MHZ, upperHz: 24_250 * MHZ},
]

/** The band of a frequency, or null outside the amateur bands (a broadcast station, for instance). */
export function bandAt(frequencyHz: number): HamBand | null {
  return HAM_BANDS.find((band) => band.lowerHz <= frequencyHz && frequencyHz <= band.upperHz) ?? null
}

/** A range of frequencies the transceiver receives, as its capabilities give it. */
export interface FrequencyRange {
  lowerFrequencyHz: bigint | number
  upperFrequencyHz: bigint | number
}

/**
 * The bands the transceiver can receive on: those that overlap one of its ranges. With no range known, all of them,
 * rather than none.
 */
export function receivableBands(ranges: readonly FrequencyRange[]): HamBand[] {
  if (ranges.length === 0) return [...HAM_BANDS]
  return HAM_BANDS.filter((band) => ranges.some((range) =>
    Number(range.lowerFrequencyHz) <= band.upperHz && band.lowerHz <= Number(range.upperFrequencyHz)))
}

/** The text of the badge: the band, or BAND outside the amateur bands. */
export function bandBadgeText(band: HamBand | null): string {
  return band?.name ?? 'BAND'
}
