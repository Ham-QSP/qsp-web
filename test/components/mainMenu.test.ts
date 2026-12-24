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

import {beforeEach, expect, test, vi} from 'vitest'
import {DOMWrapper, flushPromises} from '@vue/test-utils'
import type {Pinia} from 'pinia'
import {useAuthentStore} from '@/stores/authent'
import {useDisplayStore} from '@/stores/display'
import {element} from '../support/app'
import {tokenResponse} from '../support/jwt'
import {COMPUTER, openApp, PHONE, resize, useSignedInPinia} from '../support/shell'

let pinia: Pinia

beforeEach(() => {
  pinia = useSignedInPinia()
})

const open = (width = COMPUTER) => openApp(pinia, width)

const menuButton = () => document.body.querySelector<HTMLElement>('[aria-label="Main menu"]')
const drawer = () => document.body.querySelector<HTMLElement>('.v-navigation-drawer')
const drawerHas = (name: string) => drawer()!.classList.contains(`v-navigation-drawer--${name}`)
const entry = (title: string) => element('.v-navigation-drawer .v-list-item', title)

async function click(target: DOMWrapper<Element>) {
  await target.trigger('click')
  await flushPromises()
}

const clickMenuButton = () => click(new DOMWrapper(menuButton()!))

test('signed out, there is no menu', async () => {
  await useAuthentStore().logout()
  await open()
  expect(menuButton()).toBeNull()
  expect(drawer()).toBeNull()
})

test('on a computer the menu is a rail that the button widens', async () => {
  await open()
  expect(drawerHas('rail')).toBe(true)
  await clickMenuButton()
  expect(drawerHas('rail')).toBe(false)
  await clickMenuButton()
  expect(drawerHas('rail')).toBe(true)
})

test('the menu widened at the last visit is widened again', async () => {
  localStorage.setItem('qsp:display', JSON.stringify({version: 1, menuExpanded: true}))
  await open()
  expect(drawerHas('rail')).toBe(false)
})

test('opening the menu on a phone is not stored', async () => {
  await open(PHONE)
  await clickMenuButton()
  expect(useDisplayStore().menuExpanded).toBe(false)
  expect(localStorage.getItem('qsp:display')).toBeNull()
})

test('on a phone the menu opens over the page and closes on a choice', async () => {
  const {router} = await open(PHONE)
  expect(drawerHas('temporary')).toBe(true)
  expect(drawerHas('active')).toBe(false)
  await clickMenuButton()
  expect(drawerHas('active')).toBe(true)
  await click(entry('Stations'))
  // The overlays of Vuetify hold each navigation for a timer, in case it is the back button
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/station'))
  expect(drawerHas('active')).toBe(false)
})

test('on a phone the choice of the page shown closes the menu too', async () => {
  const {router} = await open(PHONE)
  await router.push('/rig')
  await clickMenuButton()
  await click(entry('Rig'))
  expect(drawerHas('active')).toBe(false)
})

/** A finger that goes from the left edge of the screen to the middle of it. */
async function swipeFromLeftEdge() {
  for (const [type, clientX] of [['touchstart', 5], ['touchmove', 60], ['touchmove', 300], ['touchend', 300]] as const) {
    const event = new Event(type, {cancelable: true})
    Object.defineProperty(event, 'changedTouches', {value: [{identifier: 0, clientX, clientY: 100}]})
    window.dispatchEvent(event)
    await flushPromises()
  }
}

test('on a phone a swipe from the left edge does not open the menu', async () => {
  await open(PHONE)
  await swipeFromLeftEdge()
  expect(drawerHas('active')).toBe(false)
})

test('the menu left open on a phone is closed at the next sign in', async () => {
  await open(PHONE)
  await clickMenuButton()
  await useAuthentStore().logout()
  await flushPromises()
  useAuthentStore().handleSuccessTokenResponseAcquisition(tokenResponse())
  await flushPromises()
  expect(drawerHas('active')).toBe(false)
})

test('crossing the breakpoint closes the overlay and keeps the setting', async () => {
  await open()
  await clickMenuButton()
  await resize(PHONE)
  expect(drawerHas('active')).toBe(false)
  await clickMenuButton()
  expect(drawerHas('active')).toBe(true)
  await resize(COMPUTER)
  expect(drawerHas('rail')).toBe(false)
  await resize(PHONE)
  expect(drawerHas('active')).toBe(false)
})

test('the page shown is marked in the menu', async () => {
  const {router} = await open()
  await router.push('/settings/station/s1/agents')
  await flushPromises()
  const active = [...drawer()!.querySelectorAll('.v-list-item--active')].map((node) => node.textContent?.trim())
  expect(active).toEqual(['Stations'])
})

test('a choice gives the focus back to the page', async () => {
  await open()
  const rig = entry('Rig')
  ;(rig.element as HTMLElement).focus()
  expect(document.activeElement).toBe(rig.element)
  await click(rig)
  expect(document.activeElement).toBe(document.body)
})

test('the docs open in a new tab', async () => {
  await open()
  const docs = entry('Docs')
  expect(docs.attributes('target')).toBe('_blank')
  expect(docs.attributes('rel')).toBe('noopener noreferrer')
})
