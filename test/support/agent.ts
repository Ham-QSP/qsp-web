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

import {create, fromBinary, type MessageInitShape, toBinary} from '@bufbuild/protobuf'
import {type AgentControlMessage, AgentControlMessageSchema} from '@ham-qsp/proto-files'

type Case = {case: string, value: object}

function bytes(message: MessageInitShape<typeof AgentControlMessageSchema>): Uint8Array {
  return toBinary(AgentControlMessageSchema, create(AgentControlMessageSchema, message))
}

/** A message of the agent about its transceiver, as it comes on the data channel. */
export function transceiverBytes(transceiverMessage: Case): Uint8Array {
  return bytes({message: {case: 'transceiver', value: {transceiverMessage}}} as never)
}

/** A message of the agent about itself. */
export function agentBytes(agentMessage: Case): Uint8Array {
  return bytes({message: {case: 'agent', value: {agentMessage}}} as never)
}

/** A data channel that keeps what is sent on it. */
export function fakeDataChannel(readyState: RTCDataChannelState = 'open') {
  const messages: Uint8Array[] = []
  const channel = {
    readyState,
    send: (message: Uint8Array) => messages.push(message),
  } as unknown as RTCDataChannel
  const sent = (): AgentControlMessage[] => messages.map((message) => fromBinary(AgentControlMessageSchema, message))
  /** The last message sent about the transceiver. */
  const last = () => {
    const message = sent().at(-1)?.message
    if (message?.case !== 'transceiver') throw new Error('No message about the transceiver was sent')
    return message.value.transceiverMessage as {case: string, value: Record<string, unknown>}
  }
  return {channel, sent, last}
}
