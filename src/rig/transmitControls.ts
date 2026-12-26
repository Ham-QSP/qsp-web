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
import type {FunctionCapability, LevelCapability} from './receiverControls'

/**
 * The transmit settings: power (PWR), microphone gain (MIC), speech compressor (CMP) and antenna tuner (TUN). The
 * microphone gain is kept by the browser, the others are the rig's.
 */
export type TransmitControl = 'pwr' | 'mic' | 'cmp' | 'tun'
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
