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
 * preferences/audioDeviceChoice.ts
 *
 * Pure rules for the audio device preferences, outputs and microphones alike: which devices are usable,
 * which are remembered, and which one to use. No browser or storage access here, so the rules can be
 * tested with node alone.
 */

/** Stored id meaning "let the system choose the device". */
export const DEFAULT_DEVICE_ID = ''

/** Range of the microphone gain, in dB. */
export const MIC_GAIN_MIN_DB = -20
export const MIC_GAIN_MAX_DB = 20

/** An audio device the user has seen, with the name the browser gave it. */
export interface KnownDevice {
  deviceId: string
  label: string
}

export interface StoredPreferences {
  knownOutputs: KnownDevice[]
  outputHistory: string[]
  knownInputs: KnownDevice[]
  inputHistory: string[]
  micGainDb: number
}

export type DeviceKind = 'audiooutput' | 'audioinput'

/** Aliases the browser lists next to the real devices; they are not devices of their own. */
const ALIAS_IDS = ['default', 'communications']

/** Keeps the real audio devices of this kind reported by enumerateDevices(). */
export function presentDevices(devices: { kind: string; deviceId: string; label: string }[], kind: DeviceKind): KnownDevice[] {
  return devices
    .filter(d => d.kind === kind && d.deviceId !== '' && !ALIAS_IDS.includes(d.deviceId))
    .map(d => ({deviceId: d.deviceId, label: d.label}))
}

/** Adds newly seen devices, renames known ones when a non-empty label is seen, never removes. */
export function mergeKnownDevices(known: KnownDevice[], present: KnownDevice[]): KnownDevice[] {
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

/** Moves the chosen device to the front of the history, without duplicate. */
export function recordChoice(history: string[], deviceId: string): string[] {
  return [deviceId, ...history.filter(id => id !== deviceId)]
}

/**
 * First chosen device that is the system default or currently present; the system default otherwise.
 * Devices that just failed (failedIds) are skipped, so the pick never lands on them again.
 */
export function pickDevice(history: string[], presentIds: string[], failedIds: string[] = []): string {
  const chosen = history.find(id => id === DEFAULT_DEVICE_ID || (!failedIds.includes(id) && presentIds.includes(id)))
  return chosen ?? DEFAULT_DEVICE_ID
}

/** Name to show for a present device: its own label, else the remembered one, else a generic name. */
export function deviceLabel(device: KnownDevice, known: KnownDevice[]): string {
  if (device.label !== '') return device.label
  const remembered = known.find(k => k.deviceId === device.deviceId)?.label
  return remembered !== undefined && remembered !== '' ? remembered : 'Audio device'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isKnownDevice(value: unknown): value is KnownDevice {
  return isRecord(value) && typeof value.deviceId === 'string' && typeof value.label === 'string'
}

function isKnownDevices(value: unknown): value is KnownDevice[] {
  return Array.isArray(value) && value.every(isKnownDevice)
}

function isIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string')
}

/**
 * Reads the stored JSON. Unusable output fields give empty preferences; microphone fields were added
 * later, so a missing or invalid one takes its default and never costs the output choice.
 */
export function parseStoredPreferences(raw: string | null): StoredPreferences {
  const empty: StoredPreferences = {knownOutputs: [], outputHistory: [], knownInputs: [], inputHistory: [], micGainDb: 0}
  if (raw === null) return empty
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return empty
  }
  if (!isRecord(data) || data.version !== 1) return empty
  const {knownOutputs, outputHistory, knownInputs, inputHistory, micGainDb} = data
  if (!isKnownDevices(knownOutputs) || !isIds(outputHistory)) return empty
  return {
    knownOutputs: knownOutputs.map(k => ({deviceId: k.deviceId, label: k.label})),
    outputHistory: [...outputHistory],
    knownInputs: isKnownDevices(knownInputs) ? knownInputs.map(k => ({deviceId: k.deviceId, label: k.label})) : [],
    inputHistory: isIds(inputHistory) ? [...inputHistory] : [],
    micGainDb: typeof micGainDb === 'number' && micGainDb >= MIC_GAIN_MIN_DB && micGainDb <= MIC_GAIN_MAX_DB ? micGainDb : 0,
  }
}
