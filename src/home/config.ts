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
import type {AppConfig} from '../AppConfig.ts'
import {docUrl} from './docs.ts'
import {homeImageSources} from './images.ts'

/** What the home page takes from the configuration of the deployment: the documentation and the picture. */
export function homeConfig(config: AppConfig) {
  return {
    docsHome: docUrl(config.docUrl),
    selfHosting: docUrl(config.docUrl, 'advanced/self-hosting.html'),
    image: homeImageSources(config.homeImages),
  }
}
