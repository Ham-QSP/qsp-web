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

export type SubsystemStep = 'transceiver-connecting' | 'transceiver-powering-on' | 'audio-opening' | 'audio-waiting-for-transceiver'

/** What the agent says of one of its subsystems. */
export interface SubsystemView {
  state: 'pending' | 'initialization' | 'ready' | 'error'
  step: SubsystemStep | null
  errorMessage: string
}

/** Where the connection to the agent is, from the stores. */
export interface RigConnection {
  /** A value of `ConnectionState` (components/agent/Signaling.ts), an enum that node --test cannot load. */
  state: string
  agentName: string | null
  /** The answer of the agent came back through the signaling server. */
  signaled: boolean
  /** The WebRTC connection between the browser and the agent is open. */
  sessionEstablished: boolean
  /** Audio of the rig is coming in. */
  audioFlowing: boolean
  /** The agent answered the hello with the capabilities of its transceiver. */
  transceiverReady: boolean
  /** The transceiver did not answer in time after the session opened. */
  transceiverTimedOut: boolean
  /** How many agents of the user are online. */
  agentsOnline: number
  /** The state of the transceiver as the agent tells it; null when the agent sends no state (earlier version). */
  transceiverStatus: SubsystemView | null
  /** The state of the audio as the agent tells it; null when the agent sends no state (earlier version). */
  audioStatus: SubsystemView | null
  /** The user chose to go on without the audio after its error. */
  audioErrorDismissed: boolean
}

/** pending: not started (grey); active: under way (animated); done (in color); failed: the connection failed there. */
export type StepStatus = 'pending' | 'active' | 'done' | 'failed'

export interface ConnectionStep {
  key: 'signaling' | 'session' | 'audio' | 'transceiver'
  label: string
  icon: string
  status: StepStatus
}

/** The message over the rig while it cannot be used. */
export interface RigOverlay {
  title: string
  text: string
  /** The steps of the connection; empty when no connection was asked for. */
  steps: ConnectionStep[]
  /**
   * What the user can do: choose an online agent, set an agent up when none is online, or nothing while a
   * connection is under way.
   */
  action: 'choose-agent' | 'set-up-agent' | 'audio-error' | null
  /** With the 'audio-error' action: the rig can be used without the audio. */
  canContinue: boolean
}

const CONNECTING: ReadonlySet<string> = new Set(['INIT', 'SIGNALING', 'SESSION_EXCHANGE', 'CONNECTED'])

const CHOOSE_AN_AGENT = 'Choose an online agent to control its rig.'
const NO_AGENT_ONLINE = 'None of your agents is online: start the agent next to your rig, or set one up in the settings of your station.'

/** Choose an agent when one is online, otherwise set one up. */
function pickAgent(connection: RigConnection): {text: string, action: RigOverlay['action'], canContinue: boolean} {
  return connection.agentsOnline > 0
    ? {text: CHOOSE_AN_AGENT, action: 'choose-agent', canContinue: false}
    : {text: NO_AGENT_ONLINE, action: 'set-up-agent', canContinue: false}
}

const STEP_TEXTS: Record<SubsystemStep, string> = {
  'transceiver-connecting': 'Connecting to the transceiver (and powering it on)…',
  'transceiver-powering-on': 'Powering the transceiver on…',
  'audio-opening': 'Opening the audio…',
  'audio-waiting-for-transceiver': 'Audio: waiting for the transceiver…',
}

const isError = (subsystem: SubsystemView | null): subsystem is SubsystemView => subsystem?.state === 'error'

/** One line per subsystem under way, the transceiver then the audio; null when no subsystem tells its step. */
function progressText(connection: RigConnection): string | null {
  const lines: string[] = []
  const {transceiverStatus, audioStatus} = connection
  if (transceiverStatus?.state === 'initialization' && transceiverStatus.step && !connection.transceiverReady) {
    lines.push(STEP_TEXTS[transceiverStatus.step])
  }
  if (audioStatus?.state === 'initialization' && audioStatus.step && !connection.audioFlowing) {
    lines.push(STEP_TEXTS[audioStatus.step])
  }
  return lines.length > 0 ? lines.join('\n') : null
}

/** The settings of the agents: of the station when the user has only one, otherwise the list of the stations. */
export function agentSettingsPage(stationIds: string[]): string {
  return stationIds.length === 1 ? `/settings/station/${stationIds[0]}/agents` : '/settings/station'
}

function status(done: boolean, started: boolean, failed: boolean): StepStatus {
  if (done) return 'done'
  if (failed && started) return 'failed'
  return started ? 'active' : 'pending'
}

/**
 * The steps of the connection, in order. The audio and the transceiver both start once the session is established
 * and go on in parallel.
 */
export function connectionSteps(connection: RigConnection): ConnectionStep[] {
  const failed = connection.state === 'FAILED'
  const started = CONNECTING.has(connection.state) || failed
  const sessionUp = started && connection.sessionEstablished
  const transceiverFailed = isError(connection.transceiverStatus)
  // The failure comes from the transceiver: only it shows as failed, the others did not get to run
  const spared = failed && transceiverFailed
  const resourceStatus = (done: boolean, error: boolean, timedOut: boolean): StepStatus => {
    if (error) return 'failed'
    if (done) return 'done'
    if (spared) return 'pending'
    return status(done, sessionUp, failed || timedOut)
  }
  return [
    {
      key: 'signaling',
      label: 'Signaling',
      icon: 'mdi-server-network',
      status: status(connection.signaled, started, failed),
    },
    {
      key: 'session',
      label: 'Session',
      icon: 'mdi-handshake',
      status: status(connection.sessionEstablished, started && connection.signaled, failed),
    },
    {
      key: 'audio',
      label: 'Audio',
      icon: 'mdi-volume-high',
      status: resourceStatus(connection.audioFlowing, isError(connection.audioStatus) && sessionUp && !spared, false),
    },
    {
      key: 'transceiver',
      label: 'Transceiver',
      icon: 'mdi-radio',
      status: resourceStatus(
        connection.transceiverReady,
        transceiverFailed && sessionUp,
        connection.transceiverTimedOut,
      ),
    },
  ]
}

/** The message to show over the rig, or null once every step of the connection is done. */
export function rigOverlay(connection: RigConnection): RigOverlay | null {
  if (connection.state === 'FAILED') {
    const steps = connectionSteps(connection)
    if (isError(connection.transceiverStatus)) {
      return {
        title: 'The transceiver could not be opened',
        ...pickAgent(connection),
        text: connection.transceiverStatus.errorMessage,
        steps,
      }
    }
    return {
      title: 'The connection to the agent failed',
      ...pickAgent(connection),
      // Every step done: the connection was complete, then lost. No step failed, so none is shown
      steps: steps.every((step) => step.status === 'done') ? [] : steps,
    }
  }
  if (CONNECTING.has(connection.state)) {
    const steps = connectionSteps(connection)
    if (steps.every((step) => step.status === 'done')) return null
    // The user went on without the audio: the agent may try it again (at each power-on), the rig stays usable
    if (connection.audioErrorDismissed && connection.transceiverReady) return null
    if (isError(connection.audioStatus) && !connection.audioErrorDismissed) {
      return {
        title: 'The audio of the rig could not be opened',
        text: `${connection.audioStatus.errorMessage}\nYou can still control the rig, without sound.`,
        steps,
        action: 'audio-error',
        canContinue: connection.transceiverReady,
      }
    }
    if (connection.transceiverTimedOut && !connection.transceiverReady) {
      return {
        title: 'The transceiver does not answer',
        text: 'The agent is connected, but not its transceiver: check that the rig is on and linked to the agent, then connect again.',
        steps,
        action: null,
        canContinue: false,
      }
    }
    const name = connection.agentName
    return {
      title: name ? `Connecting to ${name}…` : 'Connecting…',
      text: progressText(connection) ?? 'The rig shows as soon as the connection to the agent is complete.',
      steps,
      action: null,
      canContinue: false,
    }
  }
  return {title: 'No agent connected', ...pickAgent(connection), steps: []}
}

/**
 * A connection under way, with no failed step: the radio shows without its bar. The audio step stays failed once its
 * error is dismissed, but the user went on: it does not count then.
 */
export function isConnecting(overlay: RigOverlay | null, audioErrorDismissed: boolean): boolean {
  const steps = overlay?.steps ?? []
  return steps.length > 0 && steps.every((step) => step.status !== 'failed' || (audioErrorDismissed && step.key === 'audio'))
}

/** The color of a step: none while it waits. */
export function stepColor(status: StepStatus): string | undefined {
  if (status === 'done') return 'success'
  if (status === 'active') return 'primary'
  if (status === 'failed') return 'error'
  return undefined
}
