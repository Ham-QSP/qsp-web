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

import {defineStore} from 'pinia'

const STORAGE_KEY = 'qsp:display'

interface DisplaySettings {
  version: 1
  /** The menu on the left shows the names of its entries, instead of their icons only. */
  menuExpanded: boolean
}

/** The settings of the last visit: the defaults for what is missing or cannot be read. */
function readSettings(): Omit<DisplaySettings, 'version'> {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<DisplaySettings> | null
    return {menuExpanded: stored?.menuExpanded === true}
  } catch (e) {
    console.warn('Display settings could not be read', e)
    return {menuExpanded: false}
  }
}

/**
 * How the app is displayed in this browser, kept for the next visits. Apart from the preferences store, which only
 * loads where the browser has audio devices.
 */
export const useDisplayStore = defineStore('display', {
  state: () => readSettings(),
  actions: {
    setMenuExpanded(expanded: boolean) {
      this.menuExpanded = expanded
      try {
        const settings: DisplaySettings = {version: 1, menuExpanded: expanded}
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
      } catch (e) {
        console.warn('Display settings could not be saved', e)
      }
    },
  },
})
