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
import {defineStore} from 'pinia'
import {create, fromBinary, toBinary} from "@bufbuild/protobuf";
import {
  AgentControlMessageSchema,
  Band,
  RigAntenna,
  RigBandMessageSchema,
  RigFilterMessageSchema,
  RigFunctionMessageSchema,
  RigLevelMessageSchema,
  RigFrequencyMessageSchema,
  RigModeMessageSchema,
  RigTransmitCommandMessageSchema,
  RigTransmitEnd,
  type RigTransmitAction,
  type RigTransmitStateMessage,
  RigVfoFlag,
  RigVfoOperation,
  RigVfoOperationMessageSchema,
  RigVfoMode,
  type RigCapabilitiesMessage,
  type RigFrequencyRangeMessage,
  type RigModeFilters,
} from "@ham-qsp/proto-files";
import type {ModeFilters} from "@/rig/filterWidth";
import type {HamBand} from "@/rig/bands";
import {applyAgentMessage, type AgentSubsystems, noSubsystems} from "@/rig/subsystemStatus";
import {
  type ReceiverCapabilities,
  type ReceiverControl,
  type ReceiverFunction,
  type ReceiverState,
} from "@/rig/receiverControls";
import {
  isOnTheAir,
  isRefusal,
  noTransmitSettings,
  receiving,
  type TransmitSettings,
  type TransmitCapabilities,
  type TransmitFunction,
  type TransmitLevel,
  type TransmitStatus,
} from "@/rig/transmitControls";
import {
  activityOfState,
  functionOfTransmitControl,
  levelOfTransmitControl,
  mapTransmitCapabilities,
  transmitControlOfFunction,
  transmitControlOfLevel,
} from "@/rig/transmitProto";
import {
  functionOfReceiverFunction,
  levelOfReceiverControl,
  mapReceiverCapabilities,
  receiverControlOfLevel,
  receiverFunctionOfFunction,
} from "@/rig/receiverProto";

export enum VfoMode {
  AM = "AM",
  CW = "CW",
  USB = "USB",
  LSB = "LSB",
  RTTY = "RTTY",
  FM = "FM",
  WFM = "WFM",
  CWR = "CWR",
  RTTYR = "RTTYR",
  AMS = "AMS",
  PKTLSB = "PKTLSB",
  PKTUSB = "PKTUSB",
  PKTFM = "PKTFM",
  ECSSUSB = "ECSSUSB",
  EXSSLSB = "EXSSLSB",
  FAX = "FAX",
  SAM = "SAM",
  DSB = "DSB",
  FMN = "FMN",
  PKTAM = "PKTAM",
  P25 = "P25",
  DSTAR = "DSTAR",
  DPMR = "DPMR",
  NXDNVN = "NXDNVN",
  NXDN_N = "NXDN_N",
  DCR = "DCR",
  AMN = "AMN",
  PSK = "PSK",
  PSKR = "PSKR",
  DD = "DD",
  C4FM = "C4FM",
  PKTFMN = "PKTFMN",
  SPEC = "SPEC",
  CWN = "CWN",
}

export interface VfoState {
  frequency: number
  mode: VfoMode
  /** The width of the receive filter in Hz; null until the agent tells it. */
  filterWidth: number | null
}

export interface TransceiverFrequencyRange {
  listId: number
  lowerFrequencyHz: bigint
  upperFrequencyHz: bigint
  modes: VfoMode[]
  vfo: RigVfoFlag[]
  antenna: RigAntenna[]
  label?: string
}

export interface TransceiverCapabilities {
  rigModel: number
  modelName: string
  manufacturerName: string
  rxFrequencyRanges: TransceiverFrequencyRange[]
  txFrequencyRanges: TransceiverFrequencyRange[]
  /** The receive filter widths of each mode; a mode that is not listed has no choice of filter. */
  filters: ModeFilters[]
  /** Noise reduction, noise blanker, preamplifier, attenuator, RF gain and squelch. */
  receiver: ReceiverCapabilities
  /** What the agent offers for transmitting; null when the rig has no PTT. */
  transmit: TransmitCapabilities | null
}

function emptyReceiverState(): ReceiverState {
  return {levels: {}, functions: {}}
}

const vfoModeByRigMode: Partial<Record<RigVfoMode, VfoMode>> = {
  [RigVfoMode.AM]: VfoMode.AM,
  [RigVfoMode.CW]: VfoMode.CW,
  [RigVfoMode.USB]: VfoMode.USB,
  [RigVfoMode.LSB]: VfoMode.LSB,
  [RigVfoMode.RTTY]: VfoMode.RTTY,
  [RigVfoMode.FM]: VfoMode.FM,
  [RigVfoMode.WFM]: VfoMode.WFM,
  [RigVfoMode.CWR]: VfoMode.CWR,
  [RigVfoMode.RTTYR]: VfoMode.RTTYR,
  [RigVfoMode.AMS]: VfoMode.AMS,
  [RigVfoMode.PKTLSB]: VfoMode.PKTLSB,
  [RigVfoMode.PKTUSB]: VfoMode.PKTUSB,
  [RigVfoMode.PKTFM]: VfoMode.PKTFM,
  [RigVfoMode.ECSSUSB]: VfoMode.ECSSUSB,
  [RigVfoMode.EXSSLSB]: VfoMode.EXSSLSB,
  [RigVfoMode.FAX]: VfoMode.FAX,
  [RigVfoMode.SAM]: VfoMode.SAM,
  [RigVfoMode.DSB]: VfoMode.DSB,
  [RigVfoMode.FMN]: VfoMode.FMN,
  [RigVfoMode.PKTAM]: VfoMode.PKTAM,
  [RigVfoMode.P25]: VfoMode.P25,
  [RigVfoMode.DSTAR]: VfoMode.DSTAR,
  [RigVfoMode.DPMR]: VfoMode.DPMR,
  [RigVfoMode.NXDNVN]: VfoMode.NXDNVN,
  [RigVfoMode.NXDN_N]: VfoMode.NXDN_N,
  [RigVfoMode.DCR]: VfoMode.DCR,
  [RigVfoMode.AMN]: VfoMode.AMN,
  [RigVfoMode.PSK]: VfoMode.PSK,
  [RigVfoMode.PSKR]: VfoMode.PSKR,
  [RigVfoMode.DD]: VfoMode.DD,
  [RigVfoMode.C4FM]: VfoMode.C4FM,
  [RigVfoMode.PKTFMN]: VfoMode.PKTFMN,
  [RigVfoMode.SPEC]: VfoMode.SPEC,
  [RigVfoMode.CWN]: VfoMode.CWN,
}

const trxModeByVfoMode: Record<VfoMode, RigVfoMode> = {
  [VfoMode.AM]: RigVfoMode.AM,
  [VfoMode.CW]: RigVfoMode.CW,
  [VfoMode.USB]: RigVfoMode.USB,
  [VfoMode.LSB]: RigVfoMode.LSB,
  [VfoMode.RTTY]: RigVfoMode.RTTY,
  [VfoMode.FM]: RigVfoMode.FM,
  [VfoMode.WFM]: RigVfoMode.WFM,
  [VfoMode.CWR]: RigVfoMode.CWR,
  [VfoMode.RTTYR]: RigVfoMode.RTTYR,
  [VfoMode.AMS]: RigVfoMode.AMS,
  [VfoMode.PKTLSB]: RigVfoMode.PKTLSB,
  [VfoMode.PKTUSB]: RigVfoMode.PKTUSB,
  [VfoMode.PKTFM]: RigVfoMode.PKTFM,
  [VfoMode.ECSSUSB]: RigVfoMode.ECSSUSB,
  [VfoMode.EXSSLSB]: RigVfoMode.EXSSLSB,
  [VfoMode.FAX]: RigVfoMode.FAX,
  [VfoMode.SAM]: RigVfoMode.SAM,
  [VfoMode.DSB]: RigVfoMode.DSB,
  [VfoMode.FMN]: RigVfoMode.FMN,
  [VfoMode.PKTAM]: RigVfoMode.PKTAM,
  [VfoMode.P25]: RigVfoMode.P25,
  [VfoMode.DSTAR]: RigVfoMode.DSTAR,
  [VfoMode.DPMR]: RigVfoMode.DPMR,
  [VfoMode.NXDNVN]: RigVfoMode.NXDNVN,
  [VfoMode.NXDN_N]: RigVfoMode.NXDN_N,
  [VfoMode.DCR]: RigVfoMode.DCR,
  [VfoMode.AMN]: RigVfoMode.AMN,
  [VfoMode.PSK]: RigVfoMode.PSK,
  [VfoMode.PSKR]: RigVfoMode.PSKR,
  [VfoMode.DD]: RigVfoMode.DD,
  [VfoMode.C4FM]: RigVfoMode.C4FM,
  [VfoMode.PKTFMN]: RigVfoMode.PKTFMN,
  [VfoMode.SPEC]: RigVfoMode.SPEC,
  [VfoMode.CWN]: RigVfoMode.CWN,
}

function mapFrequencyRange(range: RigFrequencyRangeMessage): TransceiverFrequencyRange {
  return {
    listId: range.listId,
    lowerFrequencyHz: range.lowerFrequencyHz,
    upperFrequencyHz: range.upperFrequencyHz,
    modes: range.modes
      .map(mode => vfoModeByRigMode[mode])
      .filter((mode): mode is VfoMode => mode !== undefined),
    vfo: [...range.vfo],
    antenna: [...range.antenna],
    label: range.label,
  }
}

function mapModeFilters(filters: RigModeFilters): ModeFilters | null {
  const mode = vfoModeByRigMode[filters.mode]
  if (mode === undefined) return null
  return {mode, normalWidthHz: filters.normalWidthHz, widthsHz: [...filters.widthsHz]}
}

function mapTransceiverCapabilities(capabilities: RigCapabilitiesMessage): TransceiverCapabilities {
  return {
    rigModel: capabilities.rigModel,
    modelName: capabilities.modelName,
    manufacturerName: capabilities.manufacturerName,
    rxFrequencyRanges: capabilities.rxFrequencyRanges.map(mapFrequencyRange),
    txFrequencyRanges: capabilities.txFrequencyRanges.map(mapFrequencyRange),
    filters: capabilities.filters
      .map(mapModeFilters)
      .filter((filters): filters is ModeFilters => filters !== null),
    receiver: mapReceiverCapabilities(capabilities),
    transmit: mapTransmitCapabilities(capabilities),
  }
}

function uniqueModes(modes: VfoMode[]): VfoMode[] {
  return [...new Set(modes)]
}

function isDataChannelReady(dataChannel: RTCDataChannel | null, action: string): dataChannel is RTCDataChannel {
  if (dataChannel === null) {
    console.warn(`Cannot ${action}: no WebRTC data channel registered`);
    return false;
  }

  if (dataChannel.readyState !== "open") {
    console.warn(`Cannot ${action}: WebRTC data channel is not open`);
    return false;
  }

  return true;
}

export const useAgentControlStore = defineStore('agentControl', {
  state: () => {
    const dataChannel = ref<RTCDataChannel | null>(null)
    const vfoState = ref<VfoState | null>(null)
    const transceiverCapabilities = ref<TransceiverCapabilities | null>(null)
    /** Noise reduction, noise blanker and preamplifier, as the agent told them or as they were just set. */
    const receiverState = ref<ReceiverState>(emptyReceiverState())
    return {
      /** Whether the rig is on the air, as the agent says it: never from what this client asked. */
      transmitStatus: ref<TransmitStatus>(receiving()),
      /** The transmit levels and functions, as the agent told them or as they were just set. */
      transmitSettings: ref<TransmitSettings>(noTransmitSettings()),
      /** What the agent says of its subsystems, kept after the disconnection for its cause. */
      subsystems: ref<AgentSubsystems>(noSubsystems()),
      dataChannel: dataChannel,
      vfoState: vfoState,
      transceiverCapabilities: transceiverCapabilities,
      receiverState: receiverState,
    }
  },
  actions: {
    registerDataChannel(dataChannel: RTCDataChannel) {
      this.dataChannel = dataChannel;
      this.vfoState = {frequency: 0,
        mode: VfoMode.AM,
        filterWidth: null,
      };
      this.transceiverCapabilities = null;
      this.receiverState = emptyReceiverState();
      this.subsystems = noSubsystems();
      this.transmitStatus = receiving();
      this.transmitSettings = noTransmitSettings();

      const helloMessage = create(AgentControlMessageSchema, {
        message: {
          case: "agent",
          value: {
            agentMessage: {
              case: "hello",
              value: {
                protocolVersionMajor: 1,
                protocolVersionMinor: 1,
              },
            },
          },
        },
      });

      dataChannel.send(toBinary(AgentControlMessageSchema, helloMessage));
    },
    unregisterDataChannel() {
      this.dataChannel = null;
      this.vfoState = null;
      this.transceiverCapabilities = null;
      this.receiverState = emptyReceiverState();
      this.transmitStatus = receiving();
      this.transmitSettings = noTransmitSettings();
    },
    async messageReceived(message: string | Blob | ArrayBuffer | Uint8Array) {
      if (typeof message === "string") {
        console.warn("Agent control message received as string, expected protobuf bytes:", message);
        return;
      }
      if (this.vfoState === null) {
        console.error("Webrtc message received but vfostate is undefined:");
        return;
      }

      let bytes: Uint8Array;
      if (message instanceof Blob) {
        bytes = new Uint8Array(await message.arrayBuffer());
      } else if (message instanceof ArrayBuffer) {
        bytes = new Uint8Array(message);
      } else {
        bytes = message;
      }

      const protobufMessage = fromBinary(AgentControlMessageSchema, bytes);
      console.debug("Agent control protobuf message received:", protobufMessage);

      if (protobufMessage.message.case === "transceiver") {
        const transceiverMessage = protobufMessage.message.value.transceiverMessage;
        if (transceiverMessage.case === "frequencyMessage") {
          this.vfoState.frequency = Number(transceiverMessage.value.frequency);
        }
        else if (transceiverMessage.case === "modeMessage") {
          const mode = vfoModeByRigMode[transceiverMessage.value.mode];
          if (mode === undefined) {
            console.warn("Unsupported transceiver mode received:", transceiverMessage.value.mode);
            return;
          }

          this.vfoState.mode = mode;
        }
        else if (transceiverMessage.case === "levelMessage") {
          const control = receiverControlOfLevel(transceiverMessage.value.level);
          if (control) this.receiverState.levels[control] = transceiverMessage.value.value;
          const transmitControl = transmitControlOfLevel(transceiverMessage.value.level);
          if (transmitControl) this.transmitSettings.levels[transmitControl] = transceiverMessage.value.value;
        }
        else if (transceiverMessage.case === "functionMessage") {
          const control = receiverFunctionOfFunction(transceiverMessage.value.function);
          if (control) this.receiverState.functions[control] = transceiverMessage.value.enabled;
          const transmitControl = transmitControlOfFunction(transceiverMessage.value.function);
          if (transmitControl) this.transmitSettings.functions[transmitControl] = transceiverMessage.value.enabled;
        }
        else if (transceiverMessage.case === "filterMessage") {
          this.vfoState.filterWidth = transceiverMessage.value.widthHz;
        }
        else if (transceiverMessage.case === "transmitStateMessage") {
          this.applyTransmitState(transceiverMessage.value);
        }
        else if (transceiverMessage.case === "rigCapabilitiesMessage") {
          this.transceiverCapabilities = mapTransceiverCapabilities(transceiverMessage.value);
          console.log("Capabilities: {}", this.transceiverCapabilities);
        }
      }
      else if (protobufMessage.message.case === "agent") this.subsystems = applyAgentMessage(
        this.subsystems,
        protobufMessage.message.value.agentMessage,
      );
    },
    applyTransmitState(message: RigTransmitStateMessage) {
      // A refusal goes to the client that asked only: the rig is on the air as before.
      if (isRefusal(message.end)) {
        this.transmitStatus = {...this.transmitStatus, end: message.end};
        return;
      }

      const activity = activityOfState(message.state);
      if (activity === undefined) {
        console.warn("Unsupported transmit state received:", message.state);
        return;
      }

      const since = activity === "receive"
        ? null
        : this.transmitStatus.activity === activity ? this.transmitStatus.since : Date.now();
      const end = message.end === RigTransmitEnd.UNSPECIFIED ? null : message.end;
      this.transmitStatus = {activity, own: message.own, end, since};
    },
    /** Asks the agent to go on the air, to go on, or to stop. The state comes back from the agent. */
    sendTransmit(action: RigTransmitAction) {
      if (!isDataChannelReady(this.dataChannel, "transmit")) {
        return;
      }

      const commandMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "transmitCommandMessage",
              value: create(RigTransmitCommandMessageSchema, {action}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, commandMessage));
    },
    setTransmitLevel(control: TransmitLevel, value: number) {
      if (!isDataChannelReady(this.dataChannel, "set transmit level")) {
        return;
      }

      const levelMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "levelMessage",
              value: create(RigLevelMessageSchema, {vfoId: 0, level: levelOfTransmitControl(control), value}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, levelMessage));
      this.transmitSettings.levels[control] = value;
    },
    setTransmitFunction(control: TransmitFunction, enabled: boolean) {
      if (!isDataChannelReady(this.dataChannel, "set transmit function")) {
        return;
      }

      const functionMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "functionMessage",
              value: create(RigFunctionMessageSchema, {
                vfoId: 0, function: functionOfTransmitControl(control), enabled,
              }),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, functionMessage));
      this.transmitSettings.functions[control] = enabled;
    },
    // While the rig is on the air, the agent refuses another frequency, mode, filter or band: none is sent nor shown
    setFrequency(frequency: number) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (!isDataChannelReady(this.dataChannel, "set frequency")) {
        return;
      }

      const trxFrequency = create(RigFrequencyMessageSchema, {
        vfoId: 0,
        frequency: BigInt(frequency),
      });

      const frequencyMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "frequencyMessage",
              value: trxFrequency,
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, frequencyMessage));
    },
    setMode(mode: VfoMode) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (!isDataChannelReady(this.dataChannel, "set mode")) {
        return;
      }

      const trxMode = create(RigModeMessageSchema, {
        vfoId: 0,
        mode: trxModeByVfoMode[mode],
      });

      const modeMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "modeMessage",
              value: trxMode,
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, modeMessage));

      if (this.vfoState !== null) {
        this.vfoState.mode = mode;
      }
    },
    setFilterWidth(width: number) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (!isDataChannelReady(this.dataChannel, "set filter width")) {
        return;
      }

      const filterMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "filterMessage",
              value: create(RigFilterMessageSchema, {vfoId: 0, widthHz: width}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, filterMessage));

      if (this.vfoState !== null) {
        this.vfoState.filterWidth = width;
      }
    },
    setReceiverLevel(control: ReceiverControl, value: number) {
      if (!isDataChannelReady(this.dataChannel, "set level")) {
        return;
      }

      const levelMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "levelMessage",
              value: create(RigLevelMessageSchema, {vfoId: 0, level: levelOfReceiverControl(control), value}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, levelMessage));
      this.receiverState.levels[control] = value;
    },
    setReceiverFunction(control: ReceiverFunction, enabled: boolean) {
      if (!isDataChannelReady(this.dataChannel, "set function")) {
        return;
      }

      const functionMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "functionMessage",
              value: create(RigFunctionMessageSchema, {
                vfoId: 0, function: functionOfReceiverFunction(control), enabled,
              }),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, functionMessage));
      this.receiverState.functions[control] = enabled;
    },
    /** Asks the transceiver for a band: it goes back to where it was on it, as with its own band keys. */
    setBand(band: HamBand) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (!isDataChannelReady(this.dataChannel, "change band")) {
        return;
      }

      const bandMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "bandMessage",
              value: create(RigBandMessageSchema, {vfoId: 0, band: band.code as Band}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, bandMessage));
    },
    bandUp() {
      this.sendVfoOperation(RigVfoOperation.BAND_UP)
    },
    bandDown() {
      this.sendVfoOperation(RigVfoOperation.BAND_DOWN)
    },
    sendVfoOperation(operation: RigVfoOperation) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (!isDataChannelReady(this.dataChannel, "change band")) {
        return;
      }

      const trxVfoOperation = create(RigVfoOperationMessageSchema, {
        vfoId: 0,
        operation,
      });

      const vfoOperationMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "rigVfoMessage",
              value: trxVfoOperation,
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, vfoOperationMessage));
    },
    increaseFrequency(increment: number) {
      if (isOnTheAir(this.transmitStatus)) return;
      if (this.vfoState === null) {
        console.warn("Cannot increase frequency: VFO state is undefined");
        return;
      }
      const newFrequency = Number(this.vfoState.frequency + increment);
      // 0 until the agent has told the frequency: there is nothing to step from
      if (!this.vfoState.frequency || newFrequency <= 0) {
        return;
      }
      this.setFrequency(newFrequency);
      this.vfoState.frequency = newFrequency;
    },
    selectNextMode() {
      if (this.vfoState === null) {
        console.warn("Cannot select next mode: VFO state is undefined");
        return;
      }

      const selectableModes = this.selectableModesForCurrentFrequency();
      if (selectableModes.length === 0) {
        console.warn("Cannot select next mode: no selectable mode available");
        return;
      }

      const currentModeIndex = selectableModes.indexOf(this.vfoState.mode);
      const nextModeIndex = currentModeIndex === -1
        ? 0
        : (currentModeIndex + 1) % selectableModes.length;

      this.setMode(selectableModes[nextModeIndex]);
    },
    selectableModesForCurrentFrequency(): VfoMode[] {
      const capabilities = this.transceiverCapabilities;
      if (this.vfoState === null || capabilities === null) {
        return Object.values(VfoMode);
      }

      const frequency = BigInt(this.vfoState.frequency);
      const matchingRangeModes = capabilities.rxFrequencyRanges
        .filter(range => range.lowerFrequencyHz <= frequency && frequency <= range.upperFrequencyHz)
        .flatMap(range => range.modes);

      if (matchingRangeModes.length > 0) {
        return uniqueModes(matchingRangeModes);
      }

      const supportedModes = capabilities.rxFrequencyRanges.flatMap(range => range.modes);
      return supportedModes.length > 0
        ? uniqueModes(supportedModes)
        : Object.values(VfoMode);
    },
  },
})
