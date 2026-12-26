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

/** How long an audio context has to start: the browser may leave it suspended without any answer. */
export const CONTEXT_START_TIMEOUT_MS = 1000

/** What to tell the user about a microphone that could not be opened. */
export function microphoneFailure(e: unknown): string {
  const name = e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone access was refused.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found.'
  return 'The microphone could not be opened.'
}

const isRunning = (context: AudioContext) => context.state === 'running'

/** Resumes an audio context that started suspended. Throws when it does not run. */
export async function runAudioContext(context: AudioContext): Promise<void> {
  if (isRunning(context)) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CONTEXT_START_TIMEOUT_MS)
  })
  try {
    await Promise.race([context.resume(), timeout])
  } finally {
    clearTimeout(timer)
  }
  if (!isRunning(context)) throw new Error('The audio context does not run')
}

/**
 * Whether the browser opens the microphone without asking the user. Not every browser tells: the names of the
 * microphones are then the sign of a permission already given. In doubt, it is taken as asked.
 */
async function opensWithoutAsking(): Promise<boolean> {
  try {
    const {state} = await navigator.permissions.query({name: 'microphone' as PermissionName})
    return state === 'granted'
  } catch { /* the browser does not know this permission */ }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.some(({kind, label}) => kind === 'audioinput' && label !== '')
  } catch {
    return false
  }
}

const amplitude = (db: number) => 10 ** (db / 20)

interface OpenedMicrophone {
  key: string
  context: AudioContext
  gain: GainNode
  source: MediaStreamTrack
  sent: MediaStreamTrack
  /** Removes the listeners that tell a loss. */
  forget: () => void
}

export interface MicrophoneAnswer {
  /** The track to send, after the gain: silent until setLive(true). */
  track: MediaStreamTrack
  /** The browser had, or may have had, to ask the user. */
  prompted: boolean
}

/**
 * The microphone of the browser, through a gain, to a track that can be sent. It stays open between two transmissions,
 * but silent: only setLive(true) lets the voice out.
 */
export class Microphone {
  /** The microphone went away by itself (unplugged, or its sound stopped by the system while live). It is then closed. */
  onlost: (() => void) | null = null

  private opened: OpenedMicrophone | null = null
  private opening: {key: string, answer: Promise<MicrophoneAnswer>} | null = null
  private gainDb = 0
  // Bumped each time the microphone is closed: what was being opened before is dropped
  private generation = 0

  /** Open, plugged in and running: the voice can be sent now. */
  get ready(): boolean {
    return this.opened !== null && this.opened.source.readyState === 'live' && isRunning(this.opened.context)
  }

  /**
   * Opens the microphone, or gives the one already open with the same constraints. Another one is closed first. Every
   * failure leaves it closed.
   */
  open(constraints: MediaTrackConstraints, gainDb: number): Promise<MicrophoneAnswer> {
    this.setGain(gainDb)
    const key = JSON.stringify(constraints)
    if (this.opening?.key === key) return this.opening.answer
    const reusable = this.opened?.key === key && this.opened.source.readyState === 'live' ? this.opened : null
    if (!reusable) this.close()
    const opening = {key, answer: reusable ? this.wake(reusable) : this.openNew(key, constraints)}
    this.opening = opening
    const done = () => {
      if (this.opening === opening) this.opening = null
    }
    opening.answer.then(done, done)
    return opening.answer
  }

  /** Whether the microphone that is open is the one these constraints ask for. */
  isOpenedWith(constraints: MediaTrackConstraints): boolean {
    return this.opened?.key === JSON.stringify(constraints)
  }

  setGain(db: number): void {
    this.gainDb = db
    if (this.opened) this.opened.gain.gain.value = amplitude(db)
  }

  /** Lets the voice out, or makes the track that is sent silent. */
  setLive(on: boolean): void {
    if (this.opened) this.opened.sent.enabled = on
  }

  close(): void {
    this.generation++
    this.opening = null
    const opened = this.opened
    this.opened = null
    if (!opened) return
    opened.forget()
    opened.sent.enabled = false
    opened.sent.stop()
    opened.source.stop()
    void opened.context.close().catch(() => {})
  }

  private async wake(opened: OpenedMicrophone): Promise<MicrophoneAnswer> {
    const mine = this.generation
    try {
      await runAudioContext(opened.context)
      this.check(mine, opened.source)
    } catch (e) {
      if (mine === this.generation) this.close()
      throw e
    }
    return {track: opened.sent, prompted: false}
  }

  private async openNew(key: string, constraints: MediaTrackConstraints): Promise<MicrophoneAnswer> {
    const mine = this.generation
    // Created during the gesture of the user, without which a browser may leave it suspended
    const context = new AudioContext()
    let stream: MediaStream | undefined
    try {
      const silent = await opensWithoutAsking()
      this.check(mine)
      stream = await navigator.mediaDevices.getUserMedia({audio: constraints})
      const [source] = stream.getAudioTracks()
      this.check(mine, source)
      const gain = context.createGain()
      const destination = context.createMediaStreamDestination()
      context.createMediaStreamSource(stream).connect(gain)
      gain.connect(destination)
      const [sent] = destination.stream.getAudioTracks()
      sent.enabled = false
      await runAudioContext(context)
      this.check(mine, source)
      // The gain may have been changed meanwhile
      gain.gain.value = amplitude(this.gainDb)
      this.opened = {key, context, gain, source, sent, forget: this.watchLoss(context, source, sent)}
      return {track: sent, prompted: !silent}
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop())
      void context.close().catch(() => {})
      throw e
    }
  }

  private watchLoss(context: AudioContext, source: MediaStreamTrack, sent: MediaStreamTrack): () => void {
    const lose = () => {
      this.close()
      this.onlost?.()
    }
    // Stopped while silent, it is only started again at the next opening
    const changed = () => {
      if (sent.enabled && !isRunning(context)) lose()
    }
    source.addEventListener('ended', lose)
    context.addEventListener('statechange', changed)
    return () => {
      source.removeEventListener('ended', lose)
      context.removeEventListener('statechange', changed)
    }
  }

  private check(generation: number, source?: MediaStreamTrack): void {
    if (generation !== this.generation) throw new Error('The microphone was closed meanwhile')
    if (source && source.readyState !== 'live') throw new Error('The microphone went away')
  }
}
