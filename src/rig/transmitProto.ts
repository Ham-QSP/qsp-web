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

/** The translation between the transmit settings and the levels and functions of the protocol. */

import {RigFunction, RigLevel, RigTransmitState, type RigCapabilitiesMessage} from '@ham-qsp/proto-files'
import type {TransmitCapabilities, TransmitFunction, TransmitLevel, TransmitStatus} from './transmitControls'

const levelByControl: Record<TransmitLevel, RigLevel> = {
  pwr: RigLevel.RF_POWER,
  cmp: RigLevel.COMPRESSOR,
}
const controlByLevel: Partial<Record<RigLevel, TransmitLevel>> = {
  [RigLevel.RF_POWER]: 'pwr',
  [RigLevel.COMPRESSOR]: 'cmp',
}
const functionByControl: Record<TransmitFunction, RigFunction> = {
  cmp: RigFunction.COMPRESSOR,
  tun: RigFunction.TUNER,
}
const controlByFunction: Partial<Record<RigFunction, TransmitFunction>> = {
  [RigFunction.COMPRESSOR]: 'cmp',
  [RigFunction.TUNER]: 'tun',
}
const activityByState: Partial<Record<RigTransmitState, TransmitStatus['activity']>> = {
  [RigTransmitState.RECEIVE]: 'receive',
  [RigTransmitState.TRANSMIT]: 'transmit',
  [RigTransmitState.TUNE]: 'tune',
}

export function transmitControlOfLevel(level: RigLevel): TransmitLevel | undefined {
  return controlByLevel[level]
}

export function transmitControlOfFunction(rigFunction: RigFunction): TransmitFunction | undefined {
  return controlByFunction[rigFunction]
}

export function levelOfTransmitControl(control: TransmitLevel): RigLevel {
  return levelByControl[control]
}

export function functionOfTransmitControl(control: TransmitFunction): RigFunction {
  return functionByControl[control]
}

/** The activity a state of the agent stands for; undefined for a state the client does not know. */
export function activityOfState(state: RigTransmitState): TransmitStatus['activity'] | undefined {
  return activityByState[state]
}

/** What the agent offers for transmitting; null when the rig cannot be put on the air. */
export function mapTransmitCapabilities(capabilities: RigCapabilitiesMessage): TransmitCapabilities | null {
  const transmit = capabilities.transmit
  if (!transmit) return null
  const mapped: TransmitCapabilities = {
    allowed: transmit.allowed,
    timeLimitSeconds: transmit.timeLimitSeconds,
    tune: transmit.tune,
    levels: {},
    functions: {},
  }
  for (const level of capabilities.levels) {
    const control = controlByLevel[level.level]
    if (control) {
      mapped.levels[control] = {
        readable: level.readable, settable: level.settable, min: level.min, max: level.max, step: level.step,
      }
    }
  }
  for (const capability of capabilities.functions) {
    const control = controlByFunction[capability.function]
    if (control) mapped.functions[control] = {readable: capability.readable, settable: capability.settable}
  }
  return mapped
}
