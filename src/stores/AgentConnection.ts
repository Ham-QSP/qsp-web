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

import {markRaw} from 'vue'
import {defineStore} from 'pinia'
import {useAxiosStore} from "@/stores/Axios";
import {AgentConnection, ConnectionProgress, type AgentSessionDetail, ConnectionState} from "@/components/agent/Signaling";
import {QspServerInfo} from "@/components/login/QspServerInfo";
import {useAgentControlStore} from "@/stores/agentControl";
import {usePreferencesStore} from "@/stores/preferences";
import {useTransmitStore} from "@/stores/transmit";
import {noSubsystems, removeAllChildren, transceiverFailed, transceiverSilent} from "@/rig/subsystemStatus";

/** How long the agent has, once the session is open, to give the capabilities of its transceiver. */
export const TRANSCEIVER_ANSWER_TIMEOUT_MS = 15_000;

export const useAgentConnectionStore = defineStore('agentConnection', {
  state: () => {
    const agentConnectionState = ref<AgentConnection>(new AgentConnection())
    const peerConnection = ref<RTCPeerConnection | null>(null)
    /** Sends the voice to the agent: without a track until the first transmission. */
    const audioSender = ref<RTCRtpSender | null>(null)

    return {axiosStore: useAxiosStore(),
      agentControlStore: useAgentControlStore(),
      agentConnectionState,
      peerConnection,
      audioSender}
  },
  actions: {
    signalingUrl(path: string): string {
      if (!this.config.signalingServerPrefix) {
        throw new Error("Signaling server prefix is not configured");
      }

      return this.config.signalingServerPrefix + path;
    },
    async getOnlineAgents(): Promise<AgentSessionDetail[]> {
      return this.axiosStore.axios
        .get<AgentSessionDetail[]>(this.signalingUrl("/agent/online"))
        .then((response) => response.data);
    },
    async getQspServerInfo(): Promise<QspServerInfo> {
      const response = await this.axiosStore.axios
        .get<QspServerInfo>(this.signalingUrl("/server/description"));
      return response.data;
    },
    connectToAgent(agent: AgentSessionDetail) {
      // The statuses of a previous attempt must not show for this one
      this.agentControlStore.subsystems = noSubsystems();
      this.agentConnectionState.agent = agent;
      this.agentConnectionState.progress = new ConnectionProgress();
      this.agentConnectionState.state = ConnectionState.INIT;
      console.debug("Connecting to agent " + agent.id);
      const pc = new RTCPeerConnection({
        iceServers: [
          {
            urls: "stun:stun.l.google.com:19302",
          },
        ],
      });
      this.peerConnection = pc;
      // A connection left for another one, or closed, still answers: nothing of it applies to the new one
      const current = () => this.peerConnection === pc;

      const dataChannel = pc.createDataChannel("qsp-control");
      dataChannel.onopen = () => {
        if (!current()) return;
        console.debug("Data channel open");
        this.agentControlStore.registerDataChannel(dataChannel);
      };
      // A message that cannot be read is logged, not left as an unhandled rejection
      dataChannel.onmessage = (event) => {
        if (!current()) return;
        this.agentControlStore.messageReceived(event.data)
          .then(() => {
            // The transceiver cannot be opened: nothing to do on the connection, close it and keep the cause
            if (current() && transceiverFailed(this.agentControlStore.subsystems)) this.failConnection(pc);
          })
          .catch((error) => console.error("Failed to handle an agent control message", error));
      }
      dataChannel.onclose = () => {
        if (!current()) return;
        this.agentControlStore.unregisterDataChannel();
      }

      pc.ontrack = (event) => {
        if (!current()) return;
        // The track exists as soon as the answer is applied; it is unmuted when audio comes in
        const track = event.track;
        if (!track.muted) this.agentConnectionState.progress.audioFlowing = true;
        track.addEventListener('unmute', () => {
          if (current()) this.agentConnectionState.progress.audioFlowing = true;
        });
        const el: HTMLAudioElement = <HTMLAudioElement>document.createElement(event.track.kind);
        el.srcObject = event.streams[0];
        el.autoplay = true;
        el.controls = false;
        void usePreferencesStore().applyOutput(el);

        document.getElementById("remoteTracks")?.appendChild(el);
      };

      pc.oniceconnectionstatechange = () => console.log(pc.iceConnectionState);
      // Connected once the browser and the agent reach each other, not when the answer comes back
      pc.onconnectionstatechange = () => {
        if (!current()) return;
        if (pc.connectionState === "connected") {
          if (!this.agentConnectionState.progress.sessionEstablished) this.watchTransceiverAnswer(pc);
          this.agentConnectionState.progress.sessionEstablished = true;
          this.changeConnectionState(ConnectionState.CONNECTED);
        } else if (pc.connectionState === "disconnected") {
          // It may come back, but the agent does not wait for it to cut a transmission
          useTransmitStore().interrupted();
        } else if (pc.connectionState === "failed") {
          useTransmitStore().disconnect();
          this.changeConnectionState(ConnectionState.FAILED);
        }
      };
      pc.onicecandidate = (event) => {
        if (event.candidate === null && current()) {
          this.changeConnectionState(ConnectionState.SIGNALING);

          const signalCommand = {
            agentSessionId: agent.id,
            clientSdp: pc.localDescription?.sdp,
          };
          const signalResponse = this.axiosStore.axios.post(this.signalingUrl("/client/signal"), signalCommand);
          signalResponse
            .then((response) => {
              if (!current()) return;
              this.agentConnectionState.progress.signaled = true;
              this.changeConnectionState(ConnectionState.SESSION_EXCHANGE)
              pc.setRemoteDescription(
                new RTCSessionDescription({
                  sdp: response.data.serverSdp,
                  type: "answer", //FIXME
                })
              )
                .then(() => {}
                )
                .catch((error) => {
                  console.error(error);
                  if (!current()) return;
                  this.changeConnectionState(ConnectionState.FAILED);
                });
            })
            .catch((error) => {
              console.error(error);
              if (!current()) return;
              this.changeConnectionState(ConnectionState.FAILED);
            });
        }
      };

      this.audioSender = markRaw(pc.addTransceiver("audio", {direction: "sendrecv"}).sender);

      pc.createOffer()
        .then((d) => pc.setLocalDescription(d))
        .catch((e) => console.log(e));

    },
    /**
     * The transceiver step fails when the agent has not given the capabilities of its transceiver
     * [TRANSCEIVER_ANSWER_TIMEOUT_MS] after the session opened (rig off or not linked to the agent).
     */
    watchTransceiverAnswer(pc: RTCPeerConnection) {
      setTimeout(() => {
        // An agent that sends statuses is trusted to tell its failures; the timeout is for the one that says nothing
        if (this.peerConnection === pc
          && transceiverSilent(this.agentControlStore.transceiverCapabilities, this.agentControlStore.subsystems)) {
          console.warn("The transceiver did not answer within " + TRANSCEIVER_ANSWER_TIMEOUT_MS + " ms");
          this.agentConnectionState.progress.transceiverTimedOut = true;
        }
      }, TRANSCEIVER_ANSWER_TIMEOUT_MS);
    },
    /** Go on without the audio, after its error. */
    continueWithoutAudio() {
      this.agentConnectionState.progress.audioErrorDismissed = true;
    },
    /**
     * Close the current connection after a failure of the agent, keeping the progress and the statuses that tell the
     * cause.
     */
    failConnection(pc: RTCPeerConnection) {
      useTransmitStore().disconnect();
      pc.close();
      removeAllChildren(document.getElementById("remoteTracks"));
      this.changeConnectionState(ConnectionState.FAILED);
    },
    changeConnectionState(newState: ConnectionState) {
      this.agentConnectionState.state = newState;
      console.log("New connection state: " + newState);
    },
    disconnectFromAgent() {
      // First, while the agent can still be told to stop
      useTransmitStore().disconnect();
      this.changeConnectionState(ConnectionState.DISCONNECTING)

      // Close the peer connection
      if (this.peerConnection) {
        this.peerConnection.close();
        this.peerConnection = null;
      }
      this.audioSender = null;

      // Remove all audio elements from the DOM
      removeAllChildren(document.getElementById("remoteTracks"));

      // Reset connection state
      this.agentControlStore.unregisterDataChannel();
      this.agentControlStore.subsystems = noSubsystems();
      this.agentConnectionState.agent = null;
      this.agentConnectionState.progress = new ConnectionProgress();
      this.changeConnectionState(ConnectionState.NOT_CONNECTED);
    },
  },

})

export class ClientSignalResponse {
  serverSdp: string = ""
}

export class ClientSignalCommand {
  agentSessionId: string | null = null
  clientSdp: string | null = null
}
