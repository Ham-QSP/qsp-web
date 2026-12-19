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
import type {SubsystemStep, SubsystemView} from './rigOverlay'

/** The state of the subsystems of the agent, in plain types. */
export interface SubsystemStatuses {
  transceiver: SubsystemView
  audio: SubsystemView
}

/** What the agent says of its subsystems in this connection. */
export interface AgentSubsystems {
  /** What the agent says of its subsystems; null until it does. Kept after the disconnection, for its cause. */
  statuses: SubsystemStatuses | null
  /**
   * The last error of the audio in this connection, kept while the audio is not ready again (the retries of the agent
   * go through other states); null when none.
   */
  audioErrorMessage: string | null
}

/**
 * A `SubsystemStatus` of the agent status message (qsp.trxcontrol.v1), its enums as their numbers: the generated
 * enums cannot be loaded by node --test.
 */
export interface SubsystemStatusMessage {
  subsystem: number
  state: number
  step: number
  errorMessage: string
}

/** The numbers of `AgentSubsystem` (qsp.trxcontrol.v1); test/subsystemStatus.test.ts pins them to the package. */
export const AGENT_SUBSYSTEM = {TRANSCEIVER: 1, AUDIO: 2} as const

/** `SubsystemState` (qsp.trxcontrol.v1) by number; 0 is UNSPECIFIED. */
export const SUBSYSTEM_STATE_BY_NUMBER: Readonly<Record<number, SubsystemView['state']>> = {
  1: 'pending',
  2: 'initialization',
  3: 'ready',
  4: 'error',
}

/** `SubsystemStep` (qsp.trxcontrol.v1) by number; 0 is UNSPECIFIED. */
export const SUBSYSTEM_STEP_BY_NUMBER: Readonly<Record<number, SubsystemStep>> = {
  1: 'transceiver-connecting',
  2: 'transceiver-powering-on',
  3: 'audio-opening',
  4: 'audio-waiting-for-transceiver',
}

/** Nothing said yet: the state at the start of a connection. */
export function noSubsystems(): AgentSubsystems {
  return {statuses: null, audioErrorMessage: null}
}

const pending = (): SubsystemView => ({state: 'pending', step: null, errorMessage: ''})

/** One subsystem in plain types; an unknown state reads as pending, an unknown step as none. */
export function subsystemView(status: SubsystemStatusMessage): SubsystemView {
  return {
    state: SUBSYSTEM_STATE_BY_NUMBER[status.state] ?? 'pending',
    step: SUBSYSTEM_STEP_BY_NUMBER[status.step] ?? null,
    errorMessage: status.errorMessage,
  }
}

/**
 * The subsystems an agent reports, over what it said before; one it never mentioned stays pending, an unknown one
 * is ignored.
 */
export function mergeSubsystemStatuses(
  subsystems: SubsystemStatusMessage[],
  previous: SubsystemStatuses | null,
): SubsystemStatuses {
  const next: SubsystemStatuses = previous ? {...previous} : {transceiver: pending(), audio: pending()}
  for (const subsystem of subsystems) {
    if (subsystem.subsystem === AGENT_SUBSYSTEM.TRANSCEIVER) next.transceiver = subsystemView(subsystem)
    else if (subsystem.subsystem === AGENT_SUBSYSTEM.AUDIO) next.audio = subsystemView(subsystem)
  }
  return next
}

/** The error of the audio to keep: the new one on an error, none once ready, the same one otherwise. */
export function nextAudioErrorMessage(audio: SubsystemView, current: string | null): string | null {
  if (audio.state === 'error') return audio.errorMessage
  if (audio.state === 'ready') return null
  return current
}

/** The status message of the agent applied to what it said before. */
export function applySubsystemStatus(previous: AgentSubsystems, subsystems: SubsystemStatusMessage[]): AgentSubsystems {
  const statuses = mergeSubsystemStatuses(subsystems, previous.statuses)
  return {statuses, audioErrorMessage: nextAudioErrorMessage(statuses.audio, previous.audioErrorMessage)}
}

/**
 * A message of the agent (the `agentMessage` oneof of qsp.trxcontrol.v1) applied to its subsystems: only its status
 * changes them.
 */
export function applyAgentMessage(previous: AgentSubsystems, message: {case?: string, value?: unknown}): AgentSubsystems {
  if (message.case !== 'status') return previous
  return applySubsystemStatus(previous, (message.value as {subsystems: SubsystemStatusMessage[]}).subsystems)
}

/** The transceiver cannot be opened: nothing can be done on the connection, the client closes it. */
export function transceiverFailed(subsystems: AgentSubsystems): boolean {
  return subsystems.statuses?.transceiver.state === 'error'
}

/**
 * The transceiver gave no sign within the time it has: neither its capabilities nor a status. An agent that sends
 * statuses is trusted to tell its failures; the timeout is for the one that says nothing.
 */
export function transceiverSilent(capabilities: object | null, subsystems: AgentSubsystems): boolean {
  return capabilities === null && subsystems.statuses === null
}

/** The label of the audio error on the agent button, while connected; null when there is none to show. */
export function audioUnavailableLabel(connectionState: string, subsystems: AgentSubsystems): string | null {
  if (connectionState !== 'CONNECTED' || subsystems.audioErrorMessage === null) return null
  return `Audio unavailable: ${subsystems.audioErrorMessage}`
}

/** Remove every child of an element, as the audio elements of the remote tracks; nothing when it is missing. */
export function removeAllChildren<T>(element: {firstChild: T | null, removeChild(child: T): unknown} | null): void {
  if (!element) return
  while (element.firstChild) element.removeChild(element.firstChild)
}
