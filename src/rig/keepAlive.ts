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
 * Calls `send` every 250 ms, in a page in the background too, until the returned function is called. Throws when the
 * browser refuses the worker; `failed` is called when it cannot be loaded or stops on an error.
 */
export function startKeepAlive(send: () => void, failed: () => void = () => {}): () => void {
  const worker = new Worker(new URL('./keepAlive.worker.ts', import.meta.url), {type: 'module'})
  let stopped = false
  // A tick already on its way when the worker is stopped is dropped
  worker.onmessage = () => {
    if (!stopped) send()
  }
  worker.onerror = (event) => {
    console.error('The keep-alive worker failed', event.message)
    if (!stopped) failed()
  }
  return () => {
    stopped = true
    worker.terminate()
  }
}
