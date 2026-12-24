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

import {type Component, createApp} from 'vue'
import {createPinia, type Pinia, setActivePinia} from 'pinia'
import {DOMWrapper, enableAutoUnmount, flushPromises, mount} from '@vue/test-utils'
import {createMemoryHistory, createRouter, type Router} from 'vue-router'
import {createVuetify} from 'vuetify'
import {afterEach} from 'vitest'
import type {AppConfig} from '@/AppConfig'

/** The width of the window between two tests: the default one of happy-dom. */
const DEFAULT_WIDTH = 1024

/** Gives the window this width, as a resize does. */
export function setWidth(width: number): void {
  const {happyDOM} = window as unknown as {happyDOM: {setViewport(viewport: {width: number}): void}}
  happyDOM.setViewport({width})
  window.dispatchEvent(new Event('resize'))
}

enableAutoUnmount(afterEach)
afterEach(() => setWidth(DEFAULT_WIDTH))
// The dialogs and menus of Vuetify are moved to the body: emptied between two tests
afterEach(() => {
  document.body.innerHTML = ''
})

export const TEST_CONFIG: AppConfig = {
  signalingServerPrefix: 'http://signaling',
  authenticationServerPrefix: 'http://auth',
  portalUrl: 'http://portal',
}

/** A new active Pinia whose stores see the configuration, as main.ts gives it to them. */
export function useTestPinia(config: Partial<AppConfig> = {}): Pinia {
  const pinia = createPinia()
  pinia.use(() => ({config: {...TEST_CONFIG, ...config}}))
  // Pinia applies its plugins only once installed on an application
  createApp({}).use(pinia)
  setActivePinia(pinia)
  return pinia
}

/** Mounts a component with Vuetify and a router whose pages are all empty. */
export async function mountApp(
  component: Component,
  options: {pinia: Pinia, props?: Record<string, unknown>, provide?: Record<symbol, unknown>},
) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [{path: '/:path(.*)*', component: {template: '<i/>'}}],
  })
  await router.push('/start')
  const wrapper = mount(component, {
    attachTo: document.body,
    props: options.props as never,
    global: {plugins: [options.pinia, createVuetify(), router], provide: options.provide},
  })
  await flushPromises()
  return {wrapper, router}
}

/** The element whose text is exactly this one, among those matching the selector, anywhere in the page. */
export function element<E extends Element = HTMLElement>(selector: string, text: string): DOMWrapper<E> {
  const found = [...document.body.querySelectorAll<E>(selector)].find((node) => node.textContent?.trim() === text)
  if (!found) throw new Error(`No ${selector} with the text "${text}"`)
  return new DOMWrapper(found)
}

export const button = (text: string) => element<HTMLButtonElement>('button', text)

/** The input of the field with this label. */
export function field(label: string): DOMWrapper<HTMLInputElement> {
  const found = [...document.body.querySelectorAll('label')].find((node) => node.textContent?.trim() === label)
  const input = found?.closest('.v-input')?.querySelector<HTMLInputElement>('input, textarea')
  if (!input) throw new Error(`No field labelled "${label}"`)
  return new DOMWrapper(input)
}
