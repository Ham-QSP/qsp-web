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

import {RigTransmitEnd} from '@ham-qsp/proto-files'
import {type FunctionCapability, type LevelCapability, snapLevel} from './receiverControls'

/**
 * The transmit settings: power (PWR), microphone gain (MIC), speech compressor (CMP) and antenna tuner (TUN). The
 * microphone gain is kept by the browser, the others are the rig's.
 */
export type TransmitControl = 'pwr' | 'mic' | 'cmp' | 'tun'
export const TRANSMIT_CONTROLS: readonly TransmitControl[] = ['pwr', 'mic', 'cmp', 'tun']
/** The settings that are a level of the rig. */
export type TransmitLevel = 'pwr' | 'cmp'
/** The settings that are a function of the rig. */
export type TransmitFunction = 'cmp' | 'tun'

export type TransmitEnd = RigTransmitEnd

/** What the agent says of the rig on the air: only what it sends, never what this client asked. */
export interface TransmitStatus {
  activity: 'receive' | 'transmit' | 'tune'
  /** This client is the one that transmits. */
  own: boolean
  /** Why the last transmission ended or was refused; null while on the air, or when it just ended normally. */
  end: TransmitEnd | null
  /** When the rig went on the air, in ms since the epoch; null at receive. */
  since: number | null
}

/** The values of the transmit settings, as the agent told them or as they were just set. */
export interface TransmitSettings {
  levels: Partial<Record<TransmitLevel, number>>
  functions: Partial<Record<TransmitFunction, boolean>>
}

export function noTransmitSettings(): TransmitSettings {
  return {levels: {}, functions: {}}
}

/** What the agent offers to this client for transmitting. */
export interface TransmitCapabilities {
  /** This client has the right to transmit and to change the settings. */
  allowed: boolean
  timeLimitSeconds: number
  /** The rig can start a tuning of its antenna tuner. */
  tune: boolean
  levels: Partial<Record<TransmitLevel, LevelCapability>>
  functions: Partial<Record<TransmitFunction, FunctionCapability>>
}

export function receiving(): TransmitStatus {
  return {activity: 'receive', own: false, end: null, since: null}
}

/** Somebody transmits or tunes, this client or another: the frequency, the mode, the filter and the band cannot change. */
export function isOnTheAir(status: TransmitStatus): boolean {
  return status.activity !== 'receive'
}

/** The settings to show, in order. None when the rig cannot transmit or this client may not. */
export function availableTransmitControls(capabilities: TransmitCapabilities | null): TransmitControl[] {
  if (capabilities === null || !capabilities.allowed) return []
  const controls: TransmitControl[] = []
  if (capabilities.levels.pwr?.settable) controls.push('pwr')
  controls.push('mic')
  if (capabilities.levels.cmp?.settable || capabilities.functions.cmp?.settable) controls.push('cmp')
  if (capabilities.functions.tun?.settable || capabilities.tune) controls.push('tun')
  return controls
}

/** The name of a setting, for the title of its menu. */
export function transmitControlName(control: TransmitControl): string {
  if (control === 'pwr') return 'Transmit power'
  if (control === 'mic') return 'Microphone gain'
  if (control === 'cmp') return 'Speech compressor'
  return 'Antenna tuner'
}

/** The setting can be switched on or off as a function of the rig. */
export function hasTransmitSwitch(control: TransmitControl, capabilities: TransmitCapabilities): boolean {
  return (control === 'cmp' || control === 'tun') && capabilities.functions[control]?.settable === true
}

/**
 * Whether the setting is on. Without a function of the rig, the compressor is on above its lowest level. The power and
 * the microphone gain are neither on nor off.
 */
export function isTransmitControlActive(
  control: TransmitControl, capabilities: TransmitCapabilities, settings: TransmitSettings,
): boolean {
  if (control === 'pwr' || control === 'mic') return false
  if (control === 'tun' || capabilities.functions.cmp) return settings.functions[control] === true
  return (settings.levels.cmp ?? 0) > (capabilities.levels.cmp?.min ?? 0)
}

/**
 * A level as the rig shows it, from 0 to 1. The power is already a part of the full power: 0.1 is 10 % on the rig, even
 * when its range starts at 5 %. The compressor is told within its range.
 */
export function shownLevelRatio(
  control: TransmitLevel, value: number, {min, max}: Pick<LevelCapability, 'min' | 'max'>,
): number {
  if (max <= min) return 0
  return Math.min(1, Math.max(0, control === 'pwr' ? value : (value - min) / (max - min)))
}

/** The level of a setting as the rig shows it, from 0 to 1, or null when it is not known. */
export function transmitLevelRatio(
  control: TransmitControl, capabilities: TransmitCapabilities, settings: TransmitSettings,
): number | null {
  if (control !== 'pwr' && control !== 'cmp') return null
  const capability = capabilities.levels[control]
  const value = settings.levels[control]
  if (!capability || value === undefined || capability.max <= capability.min) return null
  return shownLevelRatio(control, value, capability)
}

/** What a tap on a setting sends. */
export type TransmitToggle =
  | {kind: 'function', control: TransmitFunction, enabled: boolean}
  | {kind: 'level', control: TransmitLevel, value: number}

/**
 * The command of a tap: the function switched when the rig has one, otherwise the compressor to its lowest level or
 * back to the last one used. Null for a setting that is neither on nor off: a tap then opens its menu.
 */
export function transmitToggle(
  control: TransmitControl,
  capabilities: TransmitCapabilities,
  settings: TransmitSettings,
  lastCompressor: number | undefined,
): TransmitToggle | null {
  if (control === 'pwr' || control === 'mic') return null
  const active = isTransmitControlActive(control, capabilities, settings)
  if (hasTransmitSwitch(control, capabilities)) return {kind: 'function', control, enabled: !active}
  const capability = capabilities.levels.cmp
  if (control === 'tun' || capabilities.functions.cmp || !capability?.settable) return null
  if (active) return {kind: 'level', control, value: capability.min}
  return {kind: 'level', control, value: snapLevel(lastCompressor ?? (capability.min + capability.max) / 2, capability)}
}

/** A gain for people, with its sign. */
export function formatGain(db: number): string {
  const sign = db > 0 ? '+' : db < 0 ? '−' : ''
  return `${sign}${Math.abs(db)} dB`
}

/** A refusal goes to the client that asked only, and changes nothing on the air. */
export function isRefusal(end: TransmitEnd): boolean {
  return end >= RigTransmitEnd.REFUSED_NOT_ALLOWED && end <= RigTransmitEnd.REFUSED_RIG_OFF
}

const endMessages: Partial<Record<RigTransmitEnd, string>> = {
  [RigTransmitEnd.TIME_LIMIT]: 'Transmission stopped: time limit reached',
  [RigTransmitEnd.KEEP_ALIVE_LOST]: 'Transmission stopped: connection to the station lost',
  [RigTransmitEnd.CLIENT_GONE]: 'Transmission stopped: you were disconnected',
  [RigTransmitEnd.RIG_CLOSING]: 'Transmission stopped: the radio is shutting down',
  [RigTransmitEnd.RIG_ERROR]: 'The radio failed to transmit',
  [RigTransmitEnd.REFUSED_NOT_ALLOWED]: 'You are not allowed to transmit on this station',
  [RigTransmitEnd.REFUSED_BUSY]: 'The radio is busy',
  [RigTransmitEnd.REFUSED_FREQUENCY]: 'The radio cannot transmit on this frequency or in this mode',
  [RigTransmitEnd.REFUSED_NO_AUDIO]: 'The station has no audio output to the radio',
  [RigTransmitEnd.REFUSED_RIG_OFF]: 'The radio is off',
}

/** What to tell the user about how a transmission ended or was refused; null when there is nothing to tell. */
export function endMessage(end: TransmitEnd): string | null {
  return endMessages[end] ?? null
}
