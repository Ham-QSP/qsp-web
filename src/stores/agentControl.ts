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
  AgentSubsystem,
  SubsystemState,
  SubsystemStep as ProtoSubsystemStep,
  type SubsystemStatus,
  TrxAntenna,
  TrxBandMessageSchema,
  TrxFilterMessageSchema,
  TrxFunction,
  TrxFunctionMessageSchema,
  TrxLevel,
  TrxLevelMessageSchema,
  TrxFrequencyMessageSchema,
  TrxModeMessageSchema,
  TrxVfoFlag,
  TrxVfoOperation,
  TrxVfoOperationMessageSchema,
  TrxVfoMode,
  type TrxCapabilitiesMessage,
  type RigFrequencyRangeMessage,
  type TrxModeFilters,
  type TrxLevelCapability,
  type TrxFunctionCapability,
} from "@ham-qsp/proto-files";
import type {ModeFilters} from "@/rig/filterWidth";
import type {HamBand} from "@/rig/bands";
import type {SubsystemStep, SubsystemView} from "@/rig/rigOverlay";
import {
  type ReceiverCapabilities,
  type ReceiverControl,
  type ReceiverFunction,
  type ReceiverState,
} from "@/rig/receiverControls";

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
  vfo: TrxVfoFlag[]
  antenna: TrxAntenna[]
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
  /** Noise reduction, noise blanker and preamplifier. */
  receiver: ReceiverCapabilities
}

const receiverControlByTrxLevel: Partial<Record<TrxLevel, ReceiverControl>> = {
  [TrxLevel.NOISE_REDUCTION]: 'nr',
  [TrxLevel.NOISE_BLANKER]: 'nb',
  [TrxLevel.PREAMP]: 'pre',
}
const trxLevelByReceiverControl: Record<ReceiverControl, TrxLevel> = {
  nr: TrxLevel.NOISE_REDUCTION,
  nb: TrxLevel.NOISE_BLANKER,
  pre: TrxLevel.PREAMP,
}
const receiverFunctionByTrxFunction: Partial<Record<TrxFunction, ReceiverFunction>> = {
  [TrxFunction.NOISE_REDUCTION]: 'nr',
  [TrxFunction.NOISE_BLANKER]: 'nb',
}
const trxFunctionByReceiverFunction: Record<ReceiverFunction, TrxFunction> = {
  nr: TrxFunction.NOISE_REDUCTION,
  nb: TrxFunction.NOISE_BLANKER,
}

function mapReceiverCapabilities(
  levels: TrxLevelCapability[],
  functions: TrxFunctionCapability[],
  preampDb: number[],
): ReceiverCapabilities {
  const receiver: ReceiverCapabilities = {levels: {}, functions: {}, preampDb: [...preampDb]}
  for (const level of levels) {
    const control = receiverControlByTrxLevel[level.level]
    if (control) {
      receiver.levels[control] = {
        readable: level.readable, settable: level.settable, min: level.min, max: level.max, step: level.step,
      }
    }
  }
  for (const capability of functions) {
    const control = receiverFunctionByTrxFunction[capability.function]
    if (control) receiver.functions[control] = {readable: capability.readable, settable: capability.settable}
  }
  return receiver
}

function emptyReceiverState(): ReceiverState {
  return {levels: {}, functions: {}}
}

const vfoModeByTrxMode: Partial<Record<TrxVfoMode, VfoMode>> = {
  [TrxVfoMode.AM]: VfoMode.AM,
  [TrxVfoMode.CW]: VfoMode.CW,
  [TrxVfoMode.USB]: VfoMode.USB,
  [TrxVfoMode.LSB]: VfoMode.LSB,
  [TrxVfoMode.RTTY]: VfoMode.RTTY,
  [TrxVfoMode.FM]: VfoMode.FM,
  [TrxVfoMode.WFM]: VfoMode.WFM,
  [TrxVfoMode.CWR]: VfoMode.CWR,
  [TrxVfoMode.RTTYR]: VfoMode.RTTYR,
  [TrxVfoMode.AMS]: VfoMode.AMS,
  [TrxVfoMode.PKTLSB]: VfoMode.PKTLSB,
  [TrxVfoMode.PKTUSB]: VfoMode.PKTUSB,
  [TrxVfoMode.PKTFM]: VfoMode.PKTFM,
  [TrxVfoMode.ECSSUSB]: VfoMode.ECSSUSB,
  [TrxVfoMode.EXSSLSB]: VfoMode.EXSSLSB,
  [TrxVfoMode.FAX]: VfoMode.FAX,
  [TrxVfoMode.SAM]: VfoMode.SAM,
  [TrxVfoMode.DSB]: VfoMode.DSB,
  [TrxVfoMode.FMN]: VfoMode.FMN,
  [TrxVfoMode.PKTAM]: VfoMode.PKTAM,
  [TrxVfoMode.P25]: VfoMode.P25,
  [TrxVfoMode.DSTAR]: VfoMode.DSTAR,
  [TrxVfoMode.DPMR]: VfoMode.DPMR,
  [TrxVfoMode.NXDNVN]: VfoMode.NXDNVN,
  [TrxVfoMode.NXDN_N]: VfoMode.NXDN_N,
  [TrxVfoMode.DCR]: VfoMode.DCR,
  [TrxVfoMode.AMN]: VfoMode.AMN,
  [TrxVfoMode.PSK]: VfoMode.PSK,
  [TrxVfoMode.PSKR]: VfoMode.PSKR,
  [TrxVfoMode.DD]: VfoMode.DD,
  [TrxVfoMode.C4FM]: VfoMode.C4FM,
  [TrxVfoMode.PKTFMN]: VfoMode.PKTFMN,
  [TrxVfoMode.SPEC]: VfoMode.SPEC,
  [TrxVfoMode.CWN]: VfoMode.CWN,
}

const trxModeByVfoMode: Record<VfoMode, TrxVfoMode> = {
  [VfoMode.AM]: TrxVfoMode.AM,
  [VfoMode.CW]: TrxVfoMode.CW,
  [VfoMode.USB]: TrxVfoMode.USB,
  [VfoMode.LSB]: TrxVfoMode.LSB,
  [VfoMode.RTTY]: TrxVfoMode.RTTY,
  [VfoMode.FM]: TrxVfoMode.FM,
  [VfoMode.WFM]: TrxVfoMode.WFM,
  [VfoMode.CWR]: TrxVfoMode.CWR,
  [VfoMode.RTTYR]: TrxVfoMode.RTTYR,
  [VfoMode.AMS]: TrxVfoMode.AMS,
  [VfoMode.PKTLSB]: TrxVfoMode.PKTLSB,
  [VfoMode.PKTUSB]: TrxVfoMode.PKTUSB,
  [VfoMode.PKTFM]: TrxVfoMode.PKTFM,
  [VfoMode.ECSSUSB]: TrxVfoMode.ECSSUSB,
  [VfoMode.EXSSLSB]: TrxVfoMode.EXSSLSB,
  [VfoMode.FAX]: TrxVfoMode.FAX,
  [VfoMode.SAM]: TrxVfoMode.SAM,
  [VfoMode.DSB]: TrxVfoMode.DSB,
  [VfoMode.FMN]: TrxVfoMode.FMN,
  [VfoMode.PKTAM]: TrxVfoMode.PKTAM,
  [VfoMode.P25]: TrxVfoMode.P25,
  [VfoMode.DSTAR]: TrxVfoMode.DSTAR,
  [VfoMode.DPMR]: TrxVfoMode.DPMR,
  [VfoMode.NXDNVN]: TrxVfoMode.NXDNVN,
  [VfoMode.NXDN_N]: TrxVfoMode.NXDN_N,
  [VfoMode.DCR]: TrxVfoMode.DCR,
  [VfoMode.AMN]: TrxVfoMode.AMN,
  [VfoMode.PSK]: TrxVfoMode.PSK,
  [VfoMode.PSKR]: TrxVfoMode.PSKR,
  [VfoMode.DD]: TrxVfoMode.DD,
  [VfoMode.C4FM]: TrxVfoMode.C4FM,
  [VfoMode.PKTFMN]: TrxVfoMode.PKTFMN,
  [VfoMode.SPEC]: TrxVfoMode.SPEC,
  [VfoMode.CWN]: TrxVfoMode.CWN,
}

function mapFrequencyRange(range: RigFrequencyRangeMessage): TransceiverFrequencyRange {
  return {
    listId: range.listId,
    lowerFrequencyHz: range.lowerFrequencyHz,
    upperFrequencyHz: range.upperFrequencyHz,
    modes: range.modes
      .map(mode => vfoModeByTrxMode[mode])
      .filter((mode): mode is VfoMode => mode !== undefined),
    vfo: [...range.vfo],
    antenna: [...range.antenna],
    label: range.label,
  }
}

function mapModeFilters(filters: TrxModeFilters): ModeFilters | null {
  const mode = vfoModeByTrxMode[filters.mode]
  if (mode === undefined) return null
  return {mode, normalWidthHz: filters.normalWidthHz, widthsHz: [...filters.widthsHz]}
}

function mapTransceiverCapabilities(capabilities: TrxCapabilitiesMessage): TransceiverCapabilities {
  return {
    rigModel: capabilities.rigModel,
    modelName: capabilities.modelName,
    manufacturerName: capabilities.manufacturerName,
    rxFrequencyRanges: capabilities.rxFrequencyRanges.map(mapFrequencyRange),
    txFrequencyRanges: capabilities.txFrequencyRanges.map(mapFrequencyRange),
    filters: capabilities.filters
      .map(mapModeFilters)
      .filter((filters): filters is ModeFilters => filters !== null),
    receiver: mapReceiverCapabilities(capabilities.levels, capabilities.functions, capabilities.preampDb),
  }
}

/** The state of the subsystems of the agent, in plain types. */
export interface SubsystemStatuses {
  transceiver: SubsystemView
  audio: SubsystemView
}

const subsystemStateByProto: Partial<Record<SubsystemState, SubsystemView['state']>> = {
  [SubsystemState.PENDING]: 'pending',
  [SubsystemState.INITIALIZATION]: 'initialization',
  [SubsystemState.READY]: 'ready',
  [SubsystemState.ERROR]: 'error',
}

const subsystemStepByProto: Partial<Record<ProtoSubsystemStep, SubsystemStep>> = {
  [ProtoSubsystemStep.TRANSCEIVER_CONNECTING]: 'transceiver-connecting',
  [ProtoSubsystemStep.TRANSCEIVER_POWERING_ON]: 'transceiver-powering-on',
  [ProtoSubsystemStep.AUDIO_OPENING]: 'audio-opening',
  [ProtoSubsystemStep.AUDIO_WAITING_FOR_TRANSCEIVER]: 'audio-waiting-for-transceiver',
}

function mapSubsystemStatus(status: SubsystemStatus): SubsystemView {
  return {
    state: subsystemStateByProto[status.state] ?? 'pending',
    step: subsystemStepByProto[status.step] ?? null,
    errorMessage: status.errorMessage,
  }
}

/** The subsystems an agent reports; one it does not mention stays pending. */
function mapSubsystemStatuses(subsystems: SubsystemStatus[], previous: SubsystemStatuses | null): SubsystemStatuses {
  const statuses: SubsystemStatuses = previous ?? {
    transceiver: {state: 'pending', step: null, errorMessage: ''},
    audio: {state: 'pending', step: null, errorMessage: ''},
  }
  const next = {...statuses}
  for (const subsystem of subsystems) {
    if (subsystem.subsystem === AgentSubsystem.TRANSCEIVER) next.transceiver = mapSubsystemStatus(subsystem)
    else if (subsystem.subsystem === AgentSubsystem.AUDIO) next.audio = mapSubsystemStatus(subsystem)
  }
  return next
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
    /** What the agent says of its subsystems; null until it does. Kept after the disconnection, for its cause. */
    const subsystemStatuses = ref<SubsystemStatuses | null>(null)
    /** The last error of the audio in this connection, kept while the audio is not ready again (the retries of the agent go through other states); null when none. */
    const audioErrorMessage = ref<string | null>(null)
    return {
      subsystemStatuses: subsystemStatuses,
      audioErrorMessage: audioErrorMessage,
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
      this.subsystemStatuses = null;
      this.audioErrorMessage = null;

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

      if (protobufMessage.message.case === "agent") {
        const agentMessage = protobufMessage.message.value.agentMessage;
        if (agentMessage.case === "status") {
          this.subsystemStatuses = mapSubsystemStatuses(agentMessage.value.subsystems, this.subsystemStatuses);
          const audio = this.subsystemStatuses.audio
          if (audio.state === 'error') this.audioErrorMessage = audio.errorMessage
          else if (audio.state === 'ready') this.audioErrorMessage = null
        }
      }
      else if (protobufMessage.message.case === "transceiver") {
        const transceiverMessage = protobufMessage.message.value.transceiverMessage;
        if (transceiverMessage.case === "frequencyMessage") {
          this.vfoState.frequency = Number(transceiverMessage.value.frequency);
        }
        else if (transceiverMessage.case === "modeMessage") {
          const mode = vfoModeByTrxMode[transceiverMessage.value.mode];
          if (mode === undefined) {
            console.warn("Unsupported transceiver mode received:", transceiverMessage.value.mode);
            return;
          }

          this.vfoState.mode = mode;
        }
        else if (transceiverMessage.case === "levelMessage") {
          const control = receiverControlByTrxLevel[transceiverMessage.value.level];
          if (control) this.receiverState.levels[control] = transceiverMessage.value.value;
        }
        else if (transceiverMessage.case === "functionMessage") {
          const control = receiverFunctionByTrxFunction[transceiverMessage.value.function];
          if (control) this.receiverState.functions[control] = transceiverMessage.value.enabled;
        }
        else if (transceiverMessage.case === "filterMessage") {
          this.vfoState.filterWidth = transceiverMessage.value.widthHz;
        }
        else if (transceiverMessage.case === "trxCapabilitiesMessage") {
          this.transceiverCapabilities = mapTransceiverCapabilities(transceiverMessage.value);
          console.log("Capabilities: {}", this.transceiverCapabilities);
        }
      }
    },
    setFrequency(frequency: number) {
      if (!isDataChannelReady(this.dataChannel, "set frequency")) {
        return;
      }

      const trxFrequency = create(TrxFrequencyMessageSchema, {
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
      if (!isDataChannelReady(this.dataChannel, "set mode")) {
        return;
      }

      const trxMode = create(TrxModeMessageSchema, {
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
      if (!isDataChannelReady(this.dataChannel, "set filter width")) {
        return;
      }

      const filterMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "filterMessage",
              value: create(TrxFilterMessageSchema, {vfoId: 0, widthHz: width}),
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
              value: create(TrxLevelMessageSchema, {vfoId: 0, level: trxLevelByReceiverControl[control], value}),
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
              value: create(TrxFunctionMessageSchema, {
                vfoId: 0, function: trxFunctionByReceiverFunction[control], enabled,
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
      if (!isDataChannelReady(this.dataChannel, "change band")) {
        return;
      }

      const bandMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "bandMessage",
              value: create(TrxBandMessageSchema, {vfoId: 0, band: band.code as Band}),
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, bandMessage));
    },
    bandUp() {
      this.sendVfoOperation(TrxVfoOperation.BAND_UP)
    },
    bandDown() {
      this.sendVfoOperation(TrxVfoOperation.BAND_DOWN)
    },
    sendVfoOperation(operation: TrxVfoOperation) {
      if (!isDataChannelReady(this.dataChannel, "change band")) {
        return;
      }

      const trxVfoOperation = create(TrxVfoOperationMessageSchema, {
        vfoId: 0,
        operation,
      });

      const vfoOperationMessage = create(AgentControlMessageSchema, {
        message: {
          case: "transceiver",
          value: {
            transceiverMessage: {
              case: "trxVfoMessage",
              value: trxVfoOperation,
            },
          },
        },
      });

      this.dataChannel.send(toBinary(AgentControlMessageSchema, vfoOperationMessage));
    },
    increaseFrequency(increment: number) {
      if (this.vfoState === null) {
        console.warn("Cannot increase frequency: VFO state is undefined");
        return;
      }
      const newFrequency = Number(this.vfoState.frequency + increment);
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
