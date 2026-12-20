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
 * The controls of the receiver on the display: noise reduction (NR), noise blanker (NB), preamplifier (PRE),
 * attenuator (ATT), RF gain (RF) and squelch (SQL). Each shows as a badge when the transceiver offers it: a tap
 * switches it on or off, a long press opens its settings. The RF gain is never off: its badge is on when the gain is
 * reduced, and a tap brings it back to full.
 */

export type ReceiverControl = 'nr' | 'nb' | 'pre' | 'att' | 'rf' | 'sql'
/** The controls whose level is one of a few values in dB, with 0 for off. */
export type DbControl = 'pre' | 'att'
/** The controls that are also a function of the rig, switched on or off apart from their level. */
export type ReceiverFunction = 'nr' | 'nb'

export const RECEIVER_CONTROLS: readonly ReceiverControl[] = ['nr', 'nb', 'pre', 'att', 'rf', 'sql']

export interface LevelCapability {
  readable: boolean
  settable: boolean
  min: number
  max: number
  /** The step between two values; 0 when the rig does not give it. */
  step: number
}

export interface FunctionCapability {
  readable: boolean
  settable: boolean
}

/** What the transceiver offers for these controls. */
export interface ReceiverCapabilities {
  levels: Partial<Record<ReceiverControl, LevelCapability>>
  functions: Partial<Record<ReceiverFunction, FunctionCapability>>
  /** The gains of the preamplifier in dB, without 0 (off). */
  preampDb: number[]
  /** The values of the attenuator in dB, without 0 (off). */
  attenuatorDb: number[]
}

/** The values the agent told, or that were just set. */
export interface ReceiverState {
  levels: Partial<Record<ReceiverControl, number>>
  functions: Partial<Record<ReceiverFunction, boolean>>
}

export const NO_RECEIVER_CAPABILITIES: ReceiverCapabilities = {levels: {}, functions: {}, preampDb: [], attenuatorDb: []}

function isFunction(control: ReceiverControl): control is ReceiverFunction {
  return control === 'nr' || control === 'nb'
}

export function isDbControl(control: ReceiverControl): control is DbControl {
  return control === 'pre' || control === 'att'
}

/** The values in dB the rig offers for the control, without 0 (off). */
export function dbValues(control: DbControl, capabilities: ReceiverCapabilities): number[] {
  return control === 'pre' ? capabilities.preampDb : capabilities.attenuatorDb
}

/** The badge shows the level as a bar under its text. */
export function showsLevelBar(control: ReceiverControl): boolean {
  return !isDbControl(control)
}

/** The control can be switched on or off as a function of the rig. */
export function hasSwitch(control: ReceiverControl, capabilities: ReceiverCapabilities): boolean {
  return isFunction(control) && capabilities.functions[control]?.settable === true
}

/** The level of the control can be set. */
export function hasLevel(control: ReceiverControl, capabilities: ReceiverCapabilities): boolean {
  return capabilities.levels[control]?.settable === true
}

/** The badges to show, in order: a control is shown when it can be set. */
export function availableControls(capabilities: ReceiverCapabilities): ReceiverControl[] {
  return RECEIVER_CONTROLS.filter((control) => {
    if (isDbControl(control)) return hasLevel(control, capabilities) && dbValues(control, capabilities).length > 0
    return hasSwitch(control, capabilities) || hasLevel(control, capabilities)
  })
}

/**
 * Whether the control is on. NR and NB follow their function when the rig has one; without it, as with the
 * preamplifier, the attenuator and the squelch, a level above 0 is on. The RF gain is on when it is reduced.
 */
export function isActive(control: ReceiverControl, capabilities: ReceiverCapabilities, state: ReceiverState): boolean {
  if (isFunction(control) && capabilities.functions[control]) return state.functions[control] === true
  if (control === 'rf') {
    const capability = capabilities.levels.rf
    const value = state.levels.rf
    return capability !== undefined && value !== undefined && value < capability.max
  }
  return (state.levels[control] ?? 0) > 0
}

/** The level from 0 to 1 within the range of the rig, or null when it is not known. */
export function levelRatio(control: ReceiverControl, capabilities: ReceiverCapabilities, state: ReceiverState): number | null {
  const capability = capabilities.levels[control]
  const value = state.levels[control]
  if (!capability || value === undefined) return null
  if (capability.max <= capability.min) return null
  return Math.min(1, Math.max(0, (value - capability.min) / (capability.max - capability.min)))
}

/** The text of the badge: the gain of the preamplifier or the value of the attenuator when it is on. */
export function badgeText(control: ReceiverControl, capabilities: ReceiverCapabilities, state: ReceiverState): string {
  if (control === 'pre' || control === 'att') {
    const value = Math.round(state.levels[control] ?? 0)
    return value > 0 ? `${control === 'pre' ? 'P' : 'A'}${value}` : control.toUpperCase()
  }
  return control.toUpperCase()
}

/** The choices of a control in dB: off (0), then the values, lowest first. */
export function dbChoices(values: readonly number[]): number[] {
  return [0, ...[...new Set(values)].filter((value) => value > 0).sort((a, b) => a - b)]
}

/** A level rounded to the step of the rig, within its range. */
export function snapLevel(value: number, capability: LevelCapability): number {
  const clamped = Math.min(capability.max, Math.max(capability.min, value))
  if (capability.step <= 0) return clamped
  const steps = Math.round((clamped - capability.min) / capability.step)
  return Math.min(capability.max, Number((capability.min + steps * capability.step).toFixed(6)))
}

/** A level a tap can come back to: above 0, and for the RF gain below full (full gain is where a tap goes). */
export function rememberedLevel(control: ReceiverControl, capabilities: ReceiverCapabilities, value: number): boolean {
  if (value <= 0) return false
  if (control === 'rf') return value < (capabilities.levels.rf?.max ?? 1)
  return true
}

/** What a tap on a badge sends. */
export type ReceiverCommand =
  | {kind: 'function', control: ReceiverFunction, enabled: boolean}
  | {kind: 'level', control: ReceiverControl, value: number}

/**
 * The command of a tap: the function switched when the rig has one, otherwise the level set to 0 or back to the last
 * one used (the lowest value of the preamplifier or the attenuator, or the middle of the range, when there is none
 * yet). The RF gain goes to full, or back to the last reduced gain.
 */
export function toggleCommand(
  control: ReceiverControl,
  capabilities: ReceiverCapabilities,
  state: ReceiverState,
  lastLevels: Partial<Record<ReceiverControl, number>>,
): ReceiverCommand | null {
  const active = isActive(control, capabilities, state)
  if (isFunction(control) && hasSwitch(control, capabilities)) return {kind: 'function', control, enabled: !active}

  const capability = capabilities.levels[control]
  if (!capability?.settable) return null
  if (active) return {kind: 'level', control, value: isDbControl(control) ? 0 : control === 'rf' ? capability.max : capability.min}

  if (isDbControl(control)) {
    const values = dbChoices(dbValues(control, capabilities)).slice(1)
    if (values.length === 0) return null
    const last = lastLevels[control]
    return {kind: 'level', control, value: last !== undefined && values.includes(last) ? last : values[0]}
  }
  const last = lastLevels[control]
  const usable = last !== undefined && (control === 'rf' ? last < capability.max : last > capability.min)
  const value = usable ? last : (capability.min + capability.max) / 2
  return {kind: 'level', control, value: snapLevel(value, capability)}
}

/** A level for people, in % of the range of the rig. */
export function formatLevel(ratio: number): string {
  return `${Math.round(ratio * 100)} %`
}

/** The name of a control, for the title of its menu. */
export function controlName(control: ReceiverControl): string {
  if (control === 'nr') return 'Noise reduction'
  if (control === 'nb') return 'Noise blanker'
  if (control === 'att') return 'Attenuator'
  if (control === 'rf') return 'RF gain'
  if (control === 'sql') return 'Squelch'
  return 'Preamplifier'
}
