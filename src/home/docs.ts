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

/** Where the documentation lives, when the configuration does not say otherwise. */
export const DEFAULT_DOC_URL = 'https://doc.qspradio.top'

/** A loop rather than a regular expression: /\/+$/ backtracks super-linearly on a long run of slashes. */
function withoutTrailingSlashes(value: string): string {
  let end = value.length
  while (end > 0 && value[end - 1] === '/') end--
  return value.slice(0, end)
}

/** The address of a page of the documentation: the base and the page are joined with a single slash. */
export function docUrl(base: string | undefined, page = ''): string {
  const root = withoutTrailingSlashes(base || DEFAULT_DOC_URL)
  return `${root}/${page.replace(/^\/+/, '')}`
}
