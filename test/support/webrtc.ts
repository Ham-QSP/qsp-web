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

/** The sender of the voice: it keeps the track it was given, once `ready` lets it. */
export class FakeSender {
  track: MediaStreamTrack | null = null
  /** Set by a test to hold back, or to refuse, the replacement of the track. */
  ready: Promise<void> = Promise.resolve()

  async replaceTrack(track: MediaStreamTrack | null) {
    await this.ready
    this.track = track
  }
}

/** A peer connection the test drives: nothing leaves the machine. */
export class FakePeerConnection {
  localDescription: {sdp: string} | null = null
  remoteDescription: {type: string, sdp: string} | null = null
  connectionState: RTCPeerConnectionState = 'new'
  iceConnectionState = 'new'
  closed = false
  dataChannel = {readyState: 'open', send: () => {}} as unknown as RTCDataChannel
  /** Set by a test to refuse the answer of the agent. */
  refusesAnswer = false

  // Vue must not wrap it in a reactive proxy, as it does not wrap the one of the browser
  get [Symbol.toStringTag]() {
    return 'RTCPeerConnection'
  }

  onicecandidate: ((event: {candidate: object | null}) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  oniceconnectionstatechange: (() => void) | null = null
  ontrack: ((event: object) => void) | null = null

  createDataChannel() {
    return this.dataChannel
  }

  sender = new FakeSender()

  addTransceiver() {
    return {sender: this.sender}
  }

  async createOffer() {
    return {type: 'offer', sdp: 'client-sdp'}
  }

  async setLocalDescription(description: {sdp: string}) {
    this.localDescription = description
  }

  async setRemoteDescription(description: {type: string, sdp: string}) {
    if (this.refusesAnswer) throw new Error('refused')
    this.remoteDescription = description
  }

  close() {
    this.closed = true
  }

  /** The offer is set asynchronously. */
  async offered() {
    await vi.waitFor(() => {
      if (!this.localDescription) throw new Error('no offer yet')
    })
  }

  gatheringDone() {
    this.onicecandidate?.({candidate: null})
  }

  becomes(state: RTCPeerConnectionState) {
    this.connectionState = state
    this.onconnectionstatechange?.()
  }

  receiveTrack(muted: boolean) {
    const track = Object.assign(new EventTarget(), {kind: 'audio', muted})
    this.ontrack?.({track, streams: [null]})
    return track
  }
}

export function installFakeWebRtc(): {connections: FakePeerConnection[]} {
  const connections: FakePeerConnection[] = []
  vi.stubGlobal('RTCPeerConnection', class extends FakePeerConnection {
    constructor() {
      super()
      connections.push(this)
    }
  })
  vi.stubGlobal('RTCSessionDescription', class {
    constructor(init: object) {
      Object.assign(this, init)
    }
  })
  return {connections}
}
