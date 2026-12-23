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

import {beforeEach, expect, test, vi} from 'vitest'
import {useAgentControlStore} from '@/stores/agentControl'
import {useInputDispatcherStore} from '@/stores/inputDispatcher'
import {useTestPinia} from '../support/app'

beforeEach(() => {
  useTestPinia()
})

const press = (init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', {...init, cancelable: true})
  useInputDispatcherStore().dispatchKeyboardEvent(event)
  return event
}

test.each([
  [{code: 'ArrowUp'}, 'increaseFrequency', [1000]],
  [{code: 'ArrowDown'}, 'increaseFrequency', [-1000]],
  [{code: 'ArrowUp', shiftKey: true}, 'increaseFrequency', [100]],
  [{code: 'ArrowDown', shiftKey: true}, 'increaseFrequency', [-100]],
  [{key: 'm', ctrlKey: true}, 'selectNextMode', []],
  [{key: 'b', ctrlKey: true}, 'bandUp', []],
  [{key: 'B', ctrlKey: true, shiftKey: true}, 'bandDown', []],
] as const)('%o calls %s', (init, action, args) => {
  const spy = vi.spyOn(useAgentControlStore(), action).mockImplementation(() => {})
  const event = press(init)
  expect(spy).toHaveBeenCalledWith(...args)
  expect(event.defaultPrevented).toBe(true)
})

test('a key without a shortcut is left to the browser', () => {
  expect(press({key: 'x', code: 'KeyX'}).defaultPrevented).toBe(false)
})

test('the test key does nothing on the rig', () => {
  const control = useAgentControlStore()
  const spies = [vi.spyOn(control, 'increaseFrequency'), vi.spyOn(control, 'selectNextMode'), vi.spyOn(control, 'bandUp'), vi.spyOn(control, 'bandDown')]
  press({code: 'Enter'})
  for (const spy of spies) expect(spy).not.toHaveBeenCalled()
})
