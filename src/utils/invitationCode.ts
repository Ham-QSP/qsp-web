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

export const INVITATION_STORAGE_KEY = 'qsp-invitation'

/**
 * The invitation code of the page: taken from the query (and kept in the storage so that a
 * reload or a login does not lose it), otherwise read back from the storage.
 */
export function readInvitationCode(search: string, storage: Pick<Storage, 'getItem' | 'setItem'>): string | null {
  const fromQuery = new URLSearchParams(search).get('code')
  try {
    if (fromQuery) {
      storage.setItem(INVITATION_STORAGE_KEY, fromQuery)
      return fromQuery
    }
    return storage.getItem(INVITATION_STORAGE_KEY) || null
  } catch {
    // The storage can be blocked (private mode): the code of the query is still usable.
    return fromQuery || null
  }
}

export function clearInvitationCode(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(INVITATION_STORAGE_KEY)
  } catch {
    // Nothing to forget when the storage is unavailable.
  }
}
