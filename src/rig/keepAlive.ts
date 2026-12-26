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

/** How long the worker has to load and run. */
export const WORKER_START_TIMEOUT_MS = 3000

export interface KeepAliveClock {
  /** Settles once the worker runs; rejects when it cannot, or when it is stopped before. */
  ready: Promise<void>
  /** It ticks no more, and will not again. */
  readonly stopped: boolean
  stop: () => void
}

/**
 * Calls `tick` every 250 ms, in a page in the background too, from the time the worker runs until it is stopped.
 * `failed` is called when it stops by itself: refused by the browser, not loaded, or on an error.
 */
export function startKeepAlive(tick: () => void, failed: () => void): KeepAliveClock {
  let worker: Worker | undefined
  let stopped = false
  let running!: () => void
  let refuse!: (cause: Error) => void
  const ready = new Promise<void>((resolve, reject) => {
    running = resolve
    refuse = reject
  })
  // Nobody may be waiting for it when it fails
  ready.catch(() => {})

  const stop = () => {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    worker?.terminate()
    refuse(new Error('The keep-alive is stopped'))
  }
  const fail = (cause: unknown) => {
    if (stopped) return
    console.error('The keep-alive worker failed', cause)
    stop()
    failed()
  }
  const timer = setTimeout(() => fail('it did not start'), WORKER_START_TIMEOUT_MS)

  try {
    worker = new Worker(new URL('./keepAlive.worker.ts', import.meta.url), {type: 'module'})
    worker.onmessage = () => {
      // A tick already on its way when the worker is stopped is dropped
      if (stopped) return
      clearTimeout(timer)
      running()
      tick()
    }
    worker.onerror = (event) => fail(event.message)
  } catch (e) {
    fail(e)
  }
  return {ready, stop, get stopped() { return stopped }}
}
