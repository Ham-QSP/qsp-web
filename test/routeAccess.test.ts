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
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkAccess, needsAccessCheck} from '../src/router/access.ts'

function user(authenticated: boolean, permissions: string[] = []) {
  return {
    isAuthenticated: () => authenticated,
    hasPermission: (permission: string) => permissions.includes(permission),
  }
}

test('a page that requires a signed in user sends a signed out one to the home page', () => {
  assert.equal(checkAccess({requiresAuth: true}, user(false)), '/')
})

test('a page that requires a signed in user opens for a signed in one', () => {
  assert.equal(checkAccess({requiresAuth: true}, user(true)), true)
})

test('a page with a permission sends a user without it to the settings', () => {
  assert.equal(checkAccess({permission: 'administrate'}, user(true)), '/settings')
  assert.equal(checkAccess({permission: 'administrate'}, user(true, ['administrate'])), true)
})

test('a page without requirement opens for everyone, without waiting for the session', () => {
  assert.equal(checkAccess({}, user(false)), true)
  assert.equal(needsAccessCheck({}), false)
  assert.equal(needsAccessCheck({requiresAuth: true}), true)
  assert.equal(needsAccessCheck({permission: 'administrate'}), true)
})
