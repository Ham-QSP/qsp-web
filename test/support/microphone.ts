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

import {vi} from 'vitest'

export type Device = {kind: string, deviceId: string, label: string}

/** A track of a microphone, or the one sent to the agent. */
export class FakeTrack extends EventTarget {
  kind = 'audio'
  enabled = true
  readyState: MediaStreamTrackState = 'live'

  // As in a browser, stopping a track does not tell its end
  stop() {
    this.readyState = 'ended'
  }

  /** The microphone is unplugged. */
  unplug() {
    this.readyState = 'ended'
    this.dispatchEvent(new Event('ended'))
  }
}

export class FakeAudioContext extends EventTarget {
  state = 'running'
  /** What resume() does; a test makes it fail to start. */
  onresume = () => { this.becomes('running') }
  gain = {gain: {value: 1}, connect: vi.fn()}
  source = {connect: vi.fn()}
  sent = new FakeTrack()
  destination = {}
  streamDestination = {stream: {getAudioTracks: () => [this.sent], getTracks: () => [this.sent]}}

  createMediaStreamSource() { return this.source }
  createGain() { return this.gain }
  createMediaStreamDestination() { return this.streamDestination }

  becomes(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }

  async resume() { this.onresume() }
  async close() {
    this.state = 'closed'
    this.sent.stop()
  }
}

/** Microphones and audio contexts the test drives. The permission is already granted, unless told otherwise. */
export function installFakeMicrophone() {
  const fake = {
    /** What the browser answers about the permission; null when it does not know 'microphone'. */
    permission: 'granted' as PermissionState | null,
    devices: [{kind: 'audioinput', deviceId: 'usb', label: 'USB mic'}, {kind: 'audioinput', deviceId: 'laptop', label: 'Laptop mic'}] as Device[],
    /** The state the next audio contexts start in. */
    contextState: 'running',
    onresume: null as (() => void) | null,
    contexts: [] as FakeAudioContext[],
    /** The tracks of the microphones opened, in order. */
    tracks: [] as FakeTrack[],
    getUserMedia: vi.fn<(asked: {audio: MediaTrackConstraints}) => Promise<object>>(async () => fake.stream()),
    stream() {
      const track = new FakeTrack()
      fake.tracks.push(track)
      return {getTracks: () => [track], getAudioTracks: () => [track]}
    },
    /** Holds the next request back until the test answers it. */
    hold() {
      let settle!: {grant: () => void, refuse: (name: string) => void}
      fake.getUserMedia.mockImplementationOnce(() => new Promise((resolve, reject) => {
        settle = {
          grant: () => resolve(fake.stream()),
          refuse: (name) => reject(Object.assign(new Error(name), {name})),
        }
      }))
      return {grant: () => settle.grant(), refuse: (name: string) => settle.refuse(name)}
    },
  }
  const mediaDevices = Object.assign(new EventTarget(), {
    getUserMedia: fake.getUserMedia,
    enumerateDevices: async () => fake.devices,
  })
  const permissions = {
    query: async () => {
      if (fake.permission === null) throw new TypeError('unknown permission')
      return {state: fake.permission}
    },
  }
  vi.stubGlobal('navigator', {userAgent: '', mediaDevices, permissions})
  vi.stubGlobal('AudioContext', class extends FakeAudioContext {
    constructor() {
      super()
      this.state = fake.contextState
      if (fake.onresume) this.onresume = fake.onresume
      fake.contexts.push(this)
    }
  })
  return fake
}

/** Workers that never run: they say that they are ready, then the test ticks for them. */
export class FakeWorker {
  onmessage: ((event: object) => void) | null = null
  onerror: ((event: object) => void) | null = null
  terminated = false

  constructor(readonly url: URL, readonly options: WorkerOptions) {}

  terminate() {
    this.terminated = true
  }

  tick() {
    this.onmessage?.({data: null})
  }
}

export function installFakeWorker() {
  const workers: FakeWorker[] = []
  /** `loads` is set to false by a test to leave the next workers without a sign of life. */
  const fake = {workers, loads: true}
  vi.stubGlobal('Worker', class extends FakeWorker {
    constructor(url: URL, options: WorkerOptions) {
      super(url, options)
      workers.push(this)
      if (fake.loads) queueMicrotask(() => this.tick())
    }
  })
  return fake
}
