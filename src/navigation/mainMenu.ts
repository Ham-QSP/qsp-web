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

import type {AccessUser} from '@/router/access'

/** An entry of the main menu: a page of the app, shown with its icon. */
export interface MenuEntry {
  /** The route path of the page. */
  to: string
  title: string
  /** Material Design Icons name, such as `mdi-radio`. */
  icon: string
  /** Only shown to a user with this permission. */
  permission?: string
}

const ENTRIES: MenuEntry[] = [
  {to: '/rig', title: 'Rig', icon: 'mdi-radio'},
  {to: '/settings/station', title: 'Stations', icon: 'mdi-radio-tower'},
  {to: '/settings/admin', title: 'Admin', icon: 'mdi-shield-account', permission: 'administrate'},
]

/** The entries the user may see: none when signed out, each one whose permission the user has. */
export function mainMenu(user: AccessUser): MenuEntry[] {
  if (!user.isAuthenticated()) return []
  return ENTRIES.filter((entry) => !entry.permission || user.hasPermission(entry.permission))
}

/** True on the page of the entry and on the pages below it, but not on a page that only shares its start. */
export function isActiveEntry(entry: MenuEntry, path: string): boolean {
  return path === entry.to || path.startsWith(`${entry.to}/`)
}
