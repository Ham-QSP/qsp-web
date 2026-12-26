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

import {beforeEach, describe, expect, test, vi} from 'vitest'
import {
  AgentSubsystem,
  RigFunction,
  RigLevel,
  RigTransmitAction,
  RigTransmitEnd,
  RigTransmitState,
  RigVfoMode,
  RigVfoOperation,
  SubsystemState,
} from '@ham-qsp/proto-files'
import {useAgentControlStore, VfoMode} from '@/stores/agentControl'
import {HAM_BANDS} from '@/rig/bands'
import {useTestPinia} from '../support/app'
import {agentBytes, fakeDataChannel, transceiverBytes} from '../support/agent'

let store: ReturnType<typeof useAgentControlStore>
let agent: ReturnType<typeof fakeDataChannel>

beforeEach(() => {
  useTestPinia()
  store = useAgentControlStore()
  agent = fakeDataChannel()
  // The store warns about what it ignores: expected here, and noise in the output
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  store.registerDataChannel(agent.channel)
})

const receive = (message: {case: string, value: object}) => store.messageReceived(transceiverBytes(message))

function capabilities(ranges: {lower: number, upper: number, modes: number[]}[]) {
  return receive({
    case: 'rigCapabilitiesMessage',
    value: {
      rigModel: 3073,
      modelName: 'IC-7300',
      manufacturerName: 'Icom',
      rxFrequencyRanges: ranges.map((range) => ({
        lowerFrequencyHz: BigInt(range.lower), upperFrequencyHz: BigInt(range.upper), modes: range.modes,
      })),
      levels: [{level: RigLevel.SQUELCH, readable: true, settable: true, min: 0, max: 1, step: 0.01}],
      functions: [{function: RigFunction.NOISE_REDUCTION, readable: true, settable: true}],
      preampDb: [10, 20],
      attenuatorDb: [20],
      filters: [
        {mode: RigVfoMode.LSB, normalWidthHz: 2400, widthsHz: [1800, 2400]},
        {mode: 999, normalWidthHz: 1, widthsHz: [1]},
      ],
    },
  })
}

test('registering the channel says hello and resets the state', () => {
  const [hello] = agent.sent()
  expect(hello.message.case).toBe('agent')
  expect(hello.message.value).toMatchObject({
    agentMessage: {case: 'hello', value: {protocolVersionMajor: 1, protocolVersionMinor: 1}},
  })
  expect(store.vfoState).toEqual({frequency: 0, mode: 'AM', filterWidth: null})
  expect(store.transceiverCapabilities).toBeNull()
})

test.each([
  ['Uint8Array', (bytes: Uint8Array) => bytes],
  ['ArrayBuffer', (bytes: Uint8Array) => bytes.slice().buffer],
  ['Blob', (bytes: Uint8Array) => new Blob([bytes.slice()])],
])('a frequency received as %s is shown', async (_, wrap) => {
  await store.messageReceived(wrap(transceiverBytes({case: 'frequencyMessage', value: {frequency: 7100000n}})))
  expect(store.vfoState?.frequency).toBe(7_100_000)
})

test('the frequency, mode and filter go to the agent', () => {
  store.setFrequency(14_200_000)
  expect(agent.last()).toMatchObject({case: 'frequencyMessage', value: {frequency: 14200000n}})
  store.setMode(VfoMode.USB)
  expect(agent.last()).toMatchObject({case: 'modeMessage', value: {mode: RigVfoMode.USB}})
  expect(store.vfoState?.mode).toBe('USB')
  store.setFilterWidth(2400)
  expect(agent.last()).toMatchObject({case: 'filterMessage', value: {widthHz: 2400}})
  expect(store.vfoState?.filterWidth).toBe(2400)
})

test('a band and the band steps go to the agent', () => {
  store.setBand(HAM_BANDS[5])
  expect(agent.last()).toMatchObject({case: 'bandMessage', value: {band: HAM_BANDS[5].code}})
  store.bandUp()
  expect(agent.last()).toMatchObject({case: 'rigVfoMessage', value: {operation: RigVfoOperation.BAND_UP}})
  store.bandDown()
  expect(agent.last()).toMatchObject({case: 'rigVfoMessage', value: {operation: RigVfoOperation.BAND_DOWN}})
})

test('the mode and the filter the agent reports are shown', async () => {
  await receive({case: 'modeMessage', value: {mode: RigVfoMode.CW}})
  await receive({case: 'filterMessage', value: {widthHz: 500}})
  expect(store.vfoState).toMatchObject({mode: 'CW', filterWidth: 500})
})

test.each(Object.values(VfoMode))('the mode %s survives a round trip with the agent', async (mode) => {
  store.setMode(mode)
  const sent = agent.last().value.mode
  store.setMode(mode === VfoMode.AM ? VfoMode.FM : VfoMode.AM)
  await receive({case: 'modeMessage', value: {mode: sent}})
  expect(store.vfoState?.mode).toBe(mode)
})

test.each([
  ['nr', RigLevel.NOISE_REDUCTION], ['nb', RigLevel.NOISE_BLANKER], ['pre', RigLevel.PREAMP],
  ['att', RigLevel.ATTENUATOR], ['rf', RigLevel.RF_GAIN], ['sql', RigLevel.SQUELCH],
] as const)('the level of %s is sent, kept, and followed when the agent changes it', async (control, level) => {
  store.setReceiverLevel(control, 0.5)
  expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level, value: 0.5}})
  expect(store.receiverState.levels[control]).toBe(0.5)
  await receive({case: 'levelMessage', value: {level, value: 0.25}})
  expect(store.receiverState.levels[control]).toBe(0.25)
})

test.each([
  ['nr', RigFunction.NOISE_REDUCTION], ['nb', RigFunction.NOISE_BLANKER],
] as const)('the function %s is sent, kept, and followed when the agent changes it', async (control, rigFunction) => {
  store.setReceiverFunction(control, true)
  expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: rigFunction, enabled: true}})
  expect(store.receiverState.functions[control]).toBe(true)
  await receive({case: 'functionMessage', value: {function: rigFunction, enabled: false}})
  expect(store.receiverState.functions[control]).toBe(false)
})

test('the capabilities are mapped, without the modes the client does not know', async () => {
  await capabilities([{lower: 7_000_000, upper: 7_200_000, modes: [RigVfoMode.LSB, 999, RigVfoMode.CW]}])
  expect(store.transceiverCapabilities).toMatchObject({
    rigModel: 3073,
    modelName: 'IC-7300',
    manufacturerName: 'Icom',
    rxFrequencyRanges: [{lowerFrequencyHz: 7000000n, upperFrequencyHz: 7200000n, modes: ['LSB', 'CW']}],
    filters: [{mode: 'LSB', normalWidthHz: 2400, widthsHz: [1800, 2400]}],
    receiver: {preampDb: [10, 20], attenuatorDb: [20], functions: {nr: {settable: true}}, levels: {sql: {max: 1}}},
  })
  expect(store.transceiverCapabilities?.filters).toHaveLength(1)
})

test('an unknown mode, level or function, and a text message, change nothing', async () => {
  await receive({case: 'modeMessage', value: {mode: 999}})
  await receive({case: 'levelMessage', value: {level: 999, value: 1}})
  await receive({case: 'functionMessage', value: {function: 999, enabled: true}})
  await store.messageReceived('hello')
  expect(store.vfoState).toEqual({frequency: 0, mode: 'AM', filterWidth: null})
  expect(store.receiverState).toEqual({levels: {}, functions: {}})
})

test('a message without a connection is ignored', async () => {
  store.unregisterDataChannel()
  await receive({case: 'frequencyMessage', value: {frequency: 7100000n}})
  expect(store.vfoState).toBeNull()
})

test('a status of the agent updates the subsystems, kept after the disconnection', async () => {
  await store.messageReceived(agentBytes({
    case: 'status',
    value: {subsystems: [{subsystem: AgentSubsystem.TRANSCEIVER, state: SubsystemState.ERROR, errorMessage: 'rig off'}]},
  }))
  expect(store.subsystems.statuses?.transceiver).toMatchObject({state: 'error', errorMessage: 'rig off'})
  store.unregisterDataChannel()
  expect(store.subsystems.statuses?.transceiver.state).toBe('error')
})

describe.each([
  ['the channel is closed', () => store.registerDataChannel(Object.assign(agent.channel, {readyState: 'closed'}))],
  ['the channel is gone', () => store.unregisterDataChannel()],
])('when %s', (_, close) => {
  test.each([
    ['setFrequency', () => store.setFrequency(1)],
    ['setMode', () => store.setMode(VfoMode.USB)],
    ['setFilterWidth', () => store.setFilterWidth(1)],
    ['setReceiverLevel', () => store.setReceiverLevel('sql', 1)],
    ['setReceiverFunction', () => store.setReceiverFunction('nr', true)],
    ['setBand', () => store.setBand(HAM_BANDS[0])],
    ['bandUp', () => store.bandUp()],
  ])('%s sends nothing and shows nothing', (_, command) => {
    close()
    const before = agent.sent().length
    command()
    expect(agent.sent()).toHaveLength(before)
    expect(store.vfoState?.mode ?? 'AM').toBe('AM')
    expect(store.receiverState).toEqual({levels: {}, functions: {}})
  })
})

test('the next mode goes round the modes of the range', async () => {
  await capabilities([
    {lower: 7_000_000, upper: 7_200_000, modes: [RigVfoMode.LSB, RigVfoMode.CW]},
    {lower: 14_000_000, upper: 14_350_000, modes: [RigVfoMode.USB, RigVfoMode.CW]},
  ])
  store.vfoState!.frequency = 7_100_000
  store.selectNextMode()
  expect(store.vfoState?.mode).toBe('LSB') // AM is not one of them: the first
  store.selectNextMode()
  expect(store.vfoState?.mode).toBe('CW')
  store.selectNextMode()
  expect(store.vfoState?.mode).toBe('LSB')
})

test('outside the ranges, or without them, the modes offered are those that can be', async () => {
  expect(store.selectableModesForCurrentFrequency()).toEqual(Object.values(VfoMode))
  await capabilities([
    {lower: 7_000_000, upper: 7_200_000, modes: [RigVfoMode.LSB, RigVfoMode.CW]},
    {lower: 14_000_000, upper: 14_350_000, modes: [RigVfoMode.USB, RigVfoMode.CW]},
  ])
  store.vfoState!.frequency = 1_000
  expect(store.selectableModesForCurrentFrequency()).toEqual(['LSB', 'CW', 'USB'])
  await capabilities([])
  expect(store.selectableModesForCurrentFrequency()).toEqual(Object.values(VfoMode))
})

test('increasing the frequency sends it and shows it', () => {
  store.vfoState!.frequency = 7_100_000
  store.increaseFrequency(1000)
  expect(agent.last()).toMatchObject({case: 'frequencyMessage', value: {frequency: 7101000n}})
  expect(store.vfoState?.frequency).toBe(7_101_000)
})

test('without a connection the frequency and the mode are not stepped', () => {
  store.unregisterDataChannel()
  store.increaseFrequency(1000)
  store.selectNextMode()
  expect(agent.sent()).toHaveLength(1) // the hello only
  expect(store.vfoState).toBeNull()
})

test('stepping down before the frequency is known does nothing', () => {
  store.increaseFrequency(-1000)
  expect(agent.sent()).toHaveLength(1) // the hello only
})

test.each([1000, -1000])('a step of %i is ignored while the frequency is unknown', (step) => {
  store.increaseFrequency(step)
  expect(store.vfoState?.frequency).toBe(0)
  expect(agent.sent()).toHaveLength(1)
})

test.each([-1000, -2000])('a step of %i from 1 kHz does not go to zero or under', (step) => {
  store.vfoState!.frequency = 1000
  store.increaseFrequency(step)
  expect(store.vfoState?.frequency).toBe(1000)
  expect(agent.sent()).toHaveLength(1)
})

describe('the transmit state', () => {
  const state = (value: object) => receive({case: 'transmitStateMessage', value})
  const receiving = {activity: 'receive', own: false, end: null, since: null}

  test('it starts at receive, without a connection too', () => {
    expect(store.transmitStatus).toEqual(receiving)
    store.unregisterDataChannel()
    expect(store.transmitStatus).toEqual(receiving)
  })

  test.each([
    [RigTransmitState.TRANSMIT, 'transmit'],
    [RigTransmitState.TUNE, 'tune'],
    [RigTransmitState.RECEIVE, 'receive'],
  ] as const)('the state %s of the agent is shown as %s', async (protoState, activity) => {
    await state({state: protoState, own: true})
    expect(store.transmitStatus).toMatchObject({activity, own: true, end: null})
  })

  test('it tells when the transmission began, and the time stays while it goes on', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(1_000)
      await state({state: RigTransmitState.TRANSMIT})
      vi.setSystemTime(5_000)
      await state({state: RigTransmitState.TRANSMIT, own: true})
      expect(store.transmitStatus.since).toBe(1_000)
      await state({state: RigTransmitState.RECEIVE})
      expect(store.transmitStatus.since).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('the cause of the end is kept', async () => {
    await state({state: RigTransmitState.RECEIVE, own: true, end: RigTransmitEnd.TIME_LIMIT})
    expect(store.transmitStatus).toEqual({activity: 'receive', own: true, end: RigTransmitEnd.TIME_LIMIT, since: null})
  })

  test('a state the client does not know changes nothing', async () => {
    await state({state: RigTransmitState.TRANSMIT, own: true})
    await state({state: RigTransmitState.UNSPECIFIED})
    await state({state: 99})
    expect(store.transmitStatus.activity).toBe('transmit')
  })

  test('the disconnection puts it back to receive', async () => {
    await state({state: RigTransmitState.TRANSMIT, own: true})
    store.unregisterDataChannel()
    expect(store.transmitStatus).toEqual(receiving)
  })

  test('a new connection starts at receive', async () => {
    await state({state: RigTransmitState.TRANSMIT, own: true})
    store.registerDataChannel(fakeDataChannel().channel)
    expect(store.transmitStatus).toEqual(receiving)
  })

  test('sending a request never changes it: only the agent does', () => {
    store.sendTransmit(RigTransmitAction.START)
    expect(store.transmitStatus).toEqual(receiving)
  })
})

describe('the transmit commands', () => {
  test.each([
    RigTransmitAction.START, RigTransmitAction.KEEP_ALIVE, RigTransmitAction.STOP, RigTransmitAction.TUNE,
  ])('the action %s goes to the agent', (action) => {
    store.sendTransmit(action)
    expect(agent.last()).toMatchObject({case: 'transmitCommandMessage', value: {action}})
  })

  test.each([['pwr', RigLevel.RF_POWER], ['cmp', RigLevel.COMPRESSOR]] as const)('the level %s is sent', (control, level) => {
    store.setTransmitLevel(control, 0.4)
    expect(agent.last()).toMatchObject({case: 'levelMessage', value: {level, value: expect.closeTo(0.4)}})
  })

  test.each([['cmp', RigFunction.COMPRESSOR], ['tun', RigFunction.TUNER]] as const)('the function %s is sent', (control, rigFunction) => {
    store.setTransmitFunction(control, true)
    expect(agent.last()).toMatchObject({case: 'functionMessage', value: {function: rigFunction, enabled: true}})
  })

  test('without an open channel nothing is sent', () => {
    store.unregisterDataChannel()
    const before = agent.sent().length
    store.sendTransmit(RigTransmitAction.STOP)
    store.setTransmitLevel('pwr', 0.5)
    store.setTransmitFunction('tun', false)
    expect(agent.sent()).toHaveLength(before)
  })
})

describe('the transmit capabilities', () => {
  test('they are mapped, and the receiver does not take the transmit levels', async () => {
    await receive({
      case: 'rigCapabilitiesMessage',
      value: {
        levels: [
          {level: RigLevel.RF_POWER, readable: true, settable: true, min: 0, max: 1, step: 0.01},
          {level: RigLevel.COMPRESSOR, readable: true, settable: false, min: 0, max: 1, step: 0},
        ],
        functions: [{function: RigFunction.TUNER, readable: true, settable: true}],
        transmit: {allowed: true, timeLimitSeconds: 180, tune: true},
      },
    })
    expect(store.transceiverCapabilities?.transmit).toMatchObject({
      allowed: true, timeLimitSeconds: 180, tune: true,
      levels: {pwr: {settable: true, max: 1}, cmp: {settable: false}},
      functions: {tun: {settable: true}},
    })
    expect(store.transceiverCapabilities?.receiver.levels).toEqual({})
  })

  test('a rig without PTT has none, so no setting is offered', async () => {
    await receive({case: 'rigCapabilitiesMessage', value: {modelName: 'RX only'}})
    expect(store.transceiverCapabilities?.transmit).toBeNull()
  })

  test('the transmit levels the agent reports are not taken for receiver levels', async () => {
    await receive({case: 'levelMessage', value: {level: RigLevel.RF_POWER, value: 0.5}})
    expect(store.receiverState.levels).toEqual({})
  })
})

describe('a refused transmit request', () => {
  const state = (value: object) => receive({case: 'transmitStateMessage', value})
  const refusal = RigTransmitEnd.REFUSED_BUSY

  test.each([
    ['during the transmission of another client', RigTransmitState.TRANSMIT, false],
    ['during the transmission of this client', RigTransmitState.TRANSMIT, true],
    ['during a tuning', RigTransmitState.TUNE, false],
    ['at receive', RigTransmitState.RECEIVE, false],
  ] as const)('%s only records its cause', async (_, protoState, own) => {
    await state({state: protoState, own})
    const before = {...store.transmitStatus}
    await state({state: RigTransmitState.RECEIVE, own: false, end: refusal})
    expect(store.transmitStatus).toEqual({...before, end: refusal})
  })

  test('a refusal with an unspecified or unknown state records its cause too', async () => {
    await state({state: RigTransmitState.TRANSMIT, own: false})
    await state({state: RigTransmitState.UNSPECIFIED, end: RigTransmitEnd.REFUSED_NOT_ALLOWED})
    expect(store.transmitStatus).toMatchObject({activity: 'transmit', own: false, end: RigTransmitEnd.REFUSED_NOT_ALLOWED})
    await state({state: 99, end: RigTransmitEnd.REFUSED_RIG_OFF})
    expect(store.transmitStatus).toMatchObject({activity: 'transmit', end: RigTransmitEnd.REFUSED_RIG_OFF})
  })

  test('an unknown state without a refusal stays ignored', async () => {
    await state({state: 99, end: RigTransmitEnd.TIME_LIMIT})
    expect(store.transmitStatus).toEqual({activity: 'receive', own: false, end: null, since: null})
  })

  test('two identical refusals are two new objects, so a watcher sees both', async () => {
    await state({state: RigTransmitState.RECEIVE, end: refusal})
    const first = store.transmitStatus
    await state({state: RigTransmitState.RECEIVE, end: refusal})
    expect(store.transmitStatus).toEqual(first)
    expect(store.transmitStatus).not.toBe(first)
  })
})

describe('the transmit settings', () => {
  test('they start empty', () => {
    expect(store.transmitSettings).toEqual({levels: {}, functions: {}})
  })

  test('the values the agent reports are kept, and stay out of the receiver state', async () => {
    await receive({case: 'levelMessage', value: {level: RigLevel.RF_POWER, value: 0.5}})
    await receive({case: 'levelMessage', value: {level: RigLevel.COMPRESSOR, value: 0.25}})
    await receive({case: 'functionMessage', value: {function: RigFunction.COMPRESSOR, enabled: true}})
    await receive({case: 'functionMessage', value: {function: RigFunction.TUNER, enabled: false}})
    expect(store.transmitSettings).toEqual({levels: {pwr: 0.5, cmp: 0.25}, functions: {cmp: true, tun: false}})
    expect(store.receiverState).toEqual({levels: {}, functions: {}})
  })

  test('a local change is shown at once', () => {
    store.setTransmitLevel('pwr', 0.7)
    store.setTransmitFunction('tun', true)
    expect(store.transmitSettings).toEqual({levels: {pwr: 0.7}, functions: {tun: true}})
  })

  test('nothing is kept when nothing could be sent', () => {
    store.unregisterDataChannel()
    store.setTransmitLevel('pwr', 0.7)
    store.setTransmitFunction('tun', true)
    expect(store.transmitSettings).toEqual({levels: {}, functions: {}})
  })

  test('the disconnection and a new connection reset them', async () => {
    await receive({case: 'levelMessage', value: {level: RigLevel.RF_POWER, value: 0.5}})
    store.unregisterDataChannel()
    expect(store.transmitSettings).toEqual({levels: {}, functions: {}})
    store.registerDataChannel(fakeDataChannel().channel)
    await receive({case: 'functionMessage', value: {function: RigFunction.TUNER, enabled: true}})
    store.registerDataChannel(fakeDataChannel().channel)
    expect(store.transmitSettings).toEqual({levels: {}, functions: {}})
  })
})

describe.each([
  ['this client transmits', {state: RigTransmitState.TRANSMIT, own: true}],
  ['another client transmits', {state: RigTransmitState.TRANSMIT, own: false}],
  ['the antenna tuner is tuning', {state: RigTransmitState.TUNE, own: false}],
])('while %s', (_, value) => {
  test.each([
    ['setFrequency', () => store.setFrequency(7_100_000)],
    ['increaseFrequency', () => store.increaseFrequency(1000)],
    ['setMode', () => store.setMode(VfoMode.CW)],
    ['selectNextMode', () => store.selectNextMode()],
    ['setFilterWidth', () => store.setFilterWidth(1800)],
    ['setBand', () => store.setBand(HAM_BANDS[0])],
    ['bandUp', () => store.bandUp()],
    ['bandDown', () => store.bandDown()],
  ])('%s sends nothing and shows nothing, until the reception is back', async (_, command) => {
    store.vfoState = {frequency: 7_000_000, mode: VfoMode.LSB, filterWidth: 2400}
    await receive({case: 'transmitStateMessage', value})
    const before = {...store.vfoState}
    command()
    expect(agent.sent()).toHaveLength(1) // the hello only
    expect(store.vfoState).toEqual(before)
    await receive({case: 'transmitStateMessage', value: {state: RigTransmitState.RECEIVE}})
    command()
    expect(agent.sent()).toHaveLength(2)
  })
})
