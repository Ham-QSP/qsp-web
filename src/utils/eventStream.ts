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

/**
 * Server-sent events read with fetch. The EventSource of the browser cannot send the Authorization header of
 * OAuth2: fetch can, and the headers are asked again at each connection, so that a reconnection gets a fresh token.
 */

/** An event of the stream. */
export interface StreamEvent {
  /** The `event:` field; `message` when the server gave none. */
  event: string
  /** The `data:` lines, joined with a new line. */
  data: string
  /** The `id:` field, when there is one. */
  id?: string
}

/**
 * Cuts the text of an event stream into events, whatever the size of the pieces it comes in. Follows the
 * format of the HTML specification: lines ended by CRLF, LF or CR, comments starting with a colon, and an
 * empty line that ends an event.
 */
export class EventStreamParser {
  private buffer = ''
  private event = ''
  private data: string[] = []
  private id: string | undefined
  private readonly onEvent: (event: StreamEvent) => void

  constructor(onEvent: (event: StreamEvent) => void) {
    this.onEvent = onEvent
  }

  /** Adds a piece of the stream; the events it completes are given to `onEvent`. */
  push(text: string): void {
    this.buffer += text
    const lineEnd = /\r\n|\r|\n/g
    let start = 0
    let match: RegExpExecArray | null
    while ((match = lineEnd.exec(this.buffer)) !== null) {
      // A CR at the very end may be the first half of a CRLF: wait for the next piece
      if (match[0] === '\r' && match.index === this.buffer.length - 1) break
      this.line(this.buffer.slice(start, match.index))
      start = match.index + match[0].length
    }
    this.buffer = this.buffer.slice(start)
  }

  private line(line: string): void {
    if (line === '') {
      this.dispatch()
      return
    }
    if (line.startsWith(':')) return // a comment, such as the keepalive of the server

    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)

    if (field === 'event') this.event = value
    else if (field === 'data') this.data.push(value)
    else if (field === 'id' && !value.includes('\0')) this.id = value
    // retry and the unknown fields are ignored: the delays are ours
  }

  private dispatch(): void {
    if (this.data.length > 0) {
      const event: StreamEvent = {event: this.event || 'message', data: this.data.join('\n')}
      if (this.id !== undefined) event.id = this.id
      this.onEvent(event)
    }
    this.event = ''
    this.data = []
  }
}

/** The server refused the stream for good (not signed in, no right): no reconnection. */
export class EventStreamRefused extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The event stream was refused with the HTTP status ${status}`)
    this.name = 'EventStreamRefused'
    this.status = status
  }
}

export interface EventStreamOptions {
  url: string
  /** The headers of a connection, asked again at each one: the place to get a valid token. */
  headers: () => Promise<Record<string, string>>
  onEvent: (event: StreamEvent) => void
  /** A connection is open (again). */
  onOpen?: () => void
  /** The connection was lost; another one follows after `retryInMs`. */
  onDisconnect?: (error: unknown, retryInMs: number) => void
  /** Stops the stream: no reconnection after it. */
  signal: AbortSignal
  /** Delays between the reconnections, in ms; the last one is reused. */
  retryDelaysMs?: number[]
  /** Part of a delay drawn at random (0 to 1), and its largest value in ms. */
  retryJitterRatio?: number
  retryJitterMaxMs?: number
  /** HTTP statuses after which the stream stops instead of connecting again. */
  refusedStatuses?: number[]
  /**
   * The delays start over after a connection that delivered an event and stayed open this long (ms). A server
   * that ends the stream at once (an older one that does not stream, for instance) is retried with growing delays.
   */
  healthyAfterMs?: number
  fetch?: typeof fetch
  now?: () => number
  random?: () => number
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
}

export const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000, 30_000]

/**
 * A delay drawn at random below the given one: by `ratio` of it at most and by `maxMs` at most, so that the
 * clients that lost the server together do not all come back in the same instant.
 */
export function jitteredDelay(delayMs: number, random: number, ratio = 0.5, maxMs = 10_000): number {
  const jitter = Math.min(delayMs * ratio, maxMs)
  return delayMs - jitter + jitter * Math.min(Math.max(random, 0), 1)
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, {once: true})
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}

/**
 * Reads the event stream at `url` until `signal` aborts, connecting again with growing delays when the
 * connection fails or ends. The delays start over after a connection that delivered an event and lasted
 * `healthyAfterMs`.
 *
 * Resolves when aborted; rejects with {@link EventStreamRefused} when the server answers one of
 * `refusedStatuses` (401 and 403 by default).
 */
export async function streamEvents(options: EventStreamOptions): Promise<void> {
  const {
    signal,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    refusedStatuses = [401, 403],
    healthyAfterMs = 5000,
    now = Date.now,
    random = Math.random,
    sleep = abortableSleep,
  } = options
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  let failures = 0

  while (!signal.aborted) {
    let delivered = false
    let error: unknown = null
    const startedAt = now()
    try {
      const response = await doFetch(options.url, {
        headers: {Accept: 'text/event-stream', ...(await options.headers())},
        signal,
        cache: 'no-store',
      })
      if (refusedStatuses.includes(response.status)) throw new EventStreamRefused(response.status)
      if (!response.ok || !response.body) throw new Error(`The event stream answered the HTTP status ${response.status}`)
      const type = response.headers.get('Content-Type') ?? ''
      if (!type.startsWith('text/event-stream')) throw new Error(`The event stream answered ${type || 'no content type'}`)

      options.onOpen?.()
      const parser = new EventStreamParser((event) => {
        delivered = true
        options.onEvent(event)
      })
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      for (;;) {
        const {done, value} = await reader.read()
        if (done) break
        parser.push(value)
      }
      error = new Error('The event stream ended')
    } catch (caught) {
      if (caught instanceof EventStreamRefused) throw caught
      error = caught
    }
    if (signal.aborted) return

    const healthy = delivered && now() - startedAt >= healthyAfterMs
    failures = healthy ? 1 : failures + 1
    const base = retryDelaysMs[Math.min(failures, retryDelaysMs.length) - 1] ?? 1000
    const delay = jitteredDelay(base, random(), options.retryJitterRatio, options.retryJitterMaxMs)
    options.onDisconnect?.(error, delay)
    await sleep(delay, signal)
  }
}
