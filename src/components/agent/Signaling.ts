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

export class AgentSessionDetail {
  name: string = ""
  id: string = ""
  description: string | null= null
  version: string | null = null
  type: string | null = null
}

/** How far the connection to the agent went, for the steps shown on the rig. */
export class ConnectionProgress {
  /** The answer of the agent came back through the signaling server. */
  signaled = false;
  /** The WebRTC connection between the browser and the agent is open. */
  sessionEstablished = false;
  /** Audio of the rig is coming in. */
  audioFlowing = false;
  /** The agent did not give the capabilities of its transceiver in time after the session opened. */
  transceiverTimedOut = false;
  /** The user chose to go on without the audio after its error. */
  audioErrorDismissed = false;
}

export class AgentConnection {
  agent: AgentSessionDetail | null = null;
  state: ConnectionState = ConnectionState.NOT_CONNECTED;
  progress: ConnectionProgress = new ConnectionProgress();
}

export enum ConnectionState {
  NOT_CONNECTED = "NOT_CONNECTED",
  INIT = "INIT",
  SIGNALING = "SIGNALING",
  SESSION_EXCHANGE = "SESSION_EXCHANGE",
  CONNECTED = "CONNECTED",
  FAILED = "FAILED",
  DISCONNECTING = "DISCONNECTING",
}



