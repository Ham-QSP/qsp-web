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

export interface CanvasCall {
  name: string
  args: unknown[]
  fillStyle: unknown
  strokeStyle: unknown
  globalAlpha: number
  font: unknown
}

/** A 2D context that draws nothing and notes each call, with the style it had then. */
export function recordingContext(): {context: CanvasRenderingContext2D, calls: CanvasCall[]} {
  const calls: CanvasCall[] = []
  const state: Record<string, unknown> = {globalAlpha: 1}
  const saved: Record<string, unknown>[] = []
  const context = new Proxy(state, {
    get(target, name: string) {
      if (name in target) return target[name]
      return (...args: unknown[]) => {
        if (name === 'save') saved.push({...target})
        if (name === 'restore') Object.assign(target, saved.pop())
        calls.push({name, args, fillStyle: target.fillStyle, strokeStyle: target.strokeStyle, globalAlpha: target.globalAlpha as number, font: target.font})
        return name === 'measureText' ? {width: 100, actualBoundingBoxDescent: 40} : undefined
      }
    },
  }) as unknown as CanvasRenderingContext2D
  return {context, calls}
}

/** happy-dom has no Path2D. */
export function installPath2D(): void {
  vi.stubGlobal('Path2D', class {
    constructor(public path: string) {}
  })
}
