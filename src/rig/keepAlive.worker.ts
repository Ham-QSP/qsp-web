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
 * The clock of the keep-alive. The timers of a page in the background are slowed down to one per second, which the
 * agent would take for a lost client; those of a worker are not.
 */
const KEEP_ALIVE_INTERVAL_MS = 250

// At once, to say that the worker runs
self.postMessage(null)
setInterval(() => self.postMessage(null), KEEP_ALIVE_INTERVAL_MS)

export {}
