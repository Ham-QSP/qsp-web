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
 * preferences/audioOutputChoice.ts
 *
 * Pure rules for the audio output preference: which outputs are usable,
 * which are remembered, and which one to play through. No browser or
 * storage access here, so the rules can be tested with node alone.
 */

/** Stored id meaning "let the system choose the output". */
export const DEFAULT_OUTPUT_ID = ''

/** An audio output the user has seen, with the name the browser gave it. */
export interface KnownOutput {
  deviceId: string
  label: string
}

export interface StoredPreferences {
  knownOutputs: KnownOutput[]
  outputHistory: string[]
}

/** Aliases the browser lists next to the real devices; they are not outputs of their own. */
const ALIAS_IDS = ['default', 'communications']

/** Keeps the real audio output devices reported by enumerateDevices(). */
export function presentOutputs(devices: { kind: string; deviceId: string; label: string }[]): KnownOutput[] {
  return devices
    .filter(d => d.kind === 'audiooutput' && d.deviceId !== '' && !ALIAS_IDS.includes(d.deviceId))
    .map(d => ({deviceId: d.deviceId, label: d.label}))
}

/** Adds newly seen outputs, renames known ones when a non-empty label is seen, never removes. */
export function mergeKnownOutputs(known: KnownOutput[], present: KnownOutput[]): KnownOutput[] {
  const merged = known.map(k => ({...k}))
  for (const p of present) {
    const existing = merged.find(k => k.deviceId === p.deviceId)
    if (!existing) {
      merged.push({deviceId: p.deviceId, label: p.label})
    } else if (p.label !== '') {
      existing.label = p.label
    }
  }
  return merged
}

/** Moves the chosen output to the front of the history, without duplicate. */
export function recordChoice(history: string[], deviceId: string): string[] {
  return [deviceId, ...history.filter(id => id !== deviceId)]
}

/**
 * First chosen output that is the system default or currently present; the system default otherwise.
 * Outputs that just failed to play (failedIds) are skipped, so the pick never lands on them again.
 */
export function pickOutput(history: string[], presentIds: string[], failedIds: string[] = []): string {
  const chosen = history.find(id => id === DEFAULT_OUTPUT_ID || (!failedIds.includes(id) && presentIds.includes(id)))
  return chosen ?? DEFAULT_OUTPUT_ID
}

/** Name to show for a present output: its own label, else the remembered one, else a generic name. */
export function outputLabel(output: KnownOutput, known: KnownOutput[]): string {
  if (output.label !== '') return output.label
  const remembered = known.find(k => k.deviceId === output.deviceId)?.label
  return remembered !== undefined && remembered !== '' ? remembered : 'Périphérique audio'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isKnownOutput(value: unknown): value is KnownOutput {
  return isRecord(value) && typeof value.deviceId === 'string' && typeof value.label === 'string'
}

/** Reads the stored JSON; anything unusable gives empty preferences. */
export function parseStoredPreferences(raw: string | null): StoredPreferences {
  const empty: StoredPreferences = {knownOutputs: [], outputHistory: []}
  if (raw === null) return empty
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return empty
  }
  if (!isRecord(data) || data.version !== 1) return empty
  const {knownOutputs, outputHistory} = data
  if (!Array.isArray(knownOutputs) || !knownOutputs.every(isKnownOutput)) return empty
  if (!Array.isArray(outputHistory) || !outputHistory.every(id => typeof id === 'string')) return empty
  return {
    knownOutputs: knownOutputs.map(k => ({deviceId: k.deviceId, label: k.label})),
    outputHistory: [...outputHistory],
  }
}
