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

/** The translation between the controls of the receiver on the display and the levels and functions of the protocol. */

import {RigFunction, RigLevel, type RigCapabilitiesMessage} from '@ham-qsp/proto-files'
import type {ReceiverCapabilities, ReceiverControl, ReceiverFunction} from './receiverControls'

const controlByLevel: Partial<Record<RigLevel, ReceiverControl>> = {
  [RigLevel.NOISE_REDUCTION]: 'nr',
  [RigLevel.NOISE_BLANKER]: 'nb',
  [RigLevel.PREAMP]: 'pre',
  [RigLevel.ATTENUATOR]: 'att',
  [RigLevel.RF_GAIN]: 'rf',
  [RigLevel.SQUELCH]: 'sql',
}
const levelByControl: Record<ReceiverControl, RigLevel> = {
  nr: RigLevel.NOISE_REDUCTION,
  nb: RigLevel.NOISE_BLANKER,
  pre: RigLevel.PREAMP,
  att: RigLevel.ATTENUATOR,
  rf: RigLevel.RF_GAIN,
  sql: RigLevel.SQUELCH,
}
const functionByProtocolFunction: Partial<Record<RigFunction, ReceiverFunction>> = {
  [RigFunction.NOISE_REDUCTION]: 'nr',
  [RigFunction.NOISE_BLANKER]: 'nb',
}
const protocolFunctionByFunction: Record<ReceiverFunction, RigFunction> = {
  nr: RigFunction.NOISE_REDUCTION,
  nb: RigFunction.NOISE_BLANKER,
}

export function receiverControlOfLevel(level: RigLevel): ReceiverControl | undefined {
  return controlByLevel[level]
}

export function levelOfReceiverControl(control: ReceiverControl): RigLevel {
  return levelByControl[control]
}

export function receiverFunctionOfFunction(rigFunction: RigFunction): ReceiverFunction | undefined {
  return functionByProtocolFunction[rigFunction]
}

export function functionOfReceiverFunction(control: ReceiverFunction): RigFunction {
  return protocolFunctionByFunction[control]
}

/** What the transceiver offers for the controls of the receiver. */
export function mapReceiverCapabilities(capabilities: RigCapabilitiesMessage): ReceiverCapabilities {
  const receiver: ReceiverCapabilities = {
    levels: {},
    functions: {},
    preampDb: [...capabilities.preampDb],
    attenuatorDb: [...capabilities.attenuatorDb],
  }
  for (const level of capabilities.levels) {
    const control = receiverControlOfLevel(level.level)
    if (control) {
      receiver.levels[control] = {
        readable: level.readable, settable: level.settable, min: level.min, max: level.max, step: level.step,
      }
    }
  }
  for (const capability of capabilities.functions) {
    const control = receiverFunctionOfFunction(capability.function)
    if (control) receiver.functions[control] = {readable: capability.readable, settable: capability.settable}
  }
  return receiver
}
