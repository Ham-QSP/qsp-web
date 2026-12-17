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

/** The receive filter (passband) of the transceiver: the widths it offers in each mode. */

/** The widths of the filter in a mode, as the agent tells them. */
export interface ModeFilters {
  mode: string
  /** The width the rig takes by default in this mode, in Hz. */
  normalWidthHz: number
  /** The widths it offers, narrowest first, in Hz. */
  widthsHz: number[]
}

/** The widths to choose from in a mode, narrowest first; empty when the mode has no choice of filter. */
export function filterWidths(filters: readonly ModeFilters[], mode: string): number[] {
  const modeFilters = filters.find((entry) => entry.mode === mode)
  if (!modeFilters) return []
  const widths = new Set(modeFilters.widthsHz.filter((width) => width > 0))
  if (modeFilters.normalWidthHz > 0) widths.add(modeFilters.normalWidthHz)
  return [...widths].sort((a, b) => a - b)
}

/** The width the rig takes by default in a mode, or null. */
export function normalFilterWidth(filters: readonly ModeFilters[], mode: string): number | null {
  const width = filters.find((entry) => entry.mode === mode)?.normalWidthHz ?? 0
  return width > 0 ? width : null
}

/** A width for people: 500 Hz, 2.4 kHz, 15 kHz. */
export function formatFilterWidth(width: number): string {
  if (width >= 1_000) return `${Number((width / 1_000).toFixed(2))} kHz`
  return `${width} Hz`
}
