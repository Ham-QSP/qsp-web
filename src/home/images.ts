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

/** One file of the picture of the home page, in one format (e.g. image/avif). */
export interface HomeImage {
  url: string
  type: string
}

export interface HomeImageSources {
  /** Tried in order by the browser, which takes the first format it supports. */
  sources: HomeImage[]
  /** What the browser shows when it supports none of the sources. */
  fallback: HomeImage
}

/** Shipped with the portal and replaced, once deployed, by the images of the configuration (homeImages). */
export const DEFAULT_HOME_IMAGES: HomeImage[] = [
  {url: '/home/hero-placeholder.avif', type: 'image/avif'},
  {url: '/home/hero-placeholder.jpg', type: 'image/jpeg'},
]

const isUsable = (image: HomeImage | undefined): image is HomeImage =>
  typeof image?.url === 'string' && image.url !== '' && typeof image.type === 'string' && image.type.startsWith('image/')

/**
 * The images of the configuration, from the most to the least preferred: the last one is the fallback, the others are
 * sources. An entry without a url or an image type is ignored; with none left, the default image is used.
 */
export function homeImageSources(images: HomeImage[] | null | undefined): HomeImageSources {
  const usable = (images ?? []).filter(isUsable)
  const list = usable.length > 0 ? usable : DEFAULT_HOME_IMAGES
  return {sources: list.slice(0, -1), fallback: list[list.length - 1]}
}
