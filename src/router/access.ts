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

/** What a page asks of the user, from the `meta` of its route. */
export interface AccessMeta {
  /** The page is only for a signed in user. */
  requiresAuth?: boolean
  /** The page is only for a user with this permission. */
  permission?: string
}

export interface AccessUser {
  isAuthenticated(): boolean
  hasPermission(permission: string): boolean
}

/** Where a signed out user goes: the home page, whose Get started asks to sign in. */
export const SIGNED_OUT_REDIRECT = '/'
/** Where a user without the permission of a page goes. */
export const NO_PERMISSION_REDIRECT = '/settings'

/** True when the user may open the page, otherwise the path to go to instead. */
export function checkAccess(meta: AccessMeta, user: AccessUser): true | string {
  if (meta.requiresAuth && !user.isAuthenticated()) return SIGNED_OUT_REDIRECT
  if (meta.permission && !user.hasPermission(meta.permission)) return NO_PERMISSION_REDIRECT
  return true
}

/** True when the page needs anything of the user, so that the guard waits for the restored session. */
export function needsAccessCheck(meta: AccessMeta): boolean {
  return Boolean(meta.requiresAuth || meta.permission)
}
