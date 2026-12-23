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

// happy-dom has no visual viewport, which the menus and dialogs of Vuetify read
Object.assign(globalThis, {
  visualViewport: Object.assign(new EventTarget(), {
    width: 1024, height: 768, scale: 1, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0,
  }),
})

// Vue leaves the objects of the browser as they are in a state, and tells them by their tag. Without it, the
// AbortController of happy-dom is wrapped in a reactive proxy, and a store no longer recognises its own
Object.defineProperty(AbortController.prototype, Symbol.toStringTag, {value: 'AbortController', configurable: true})

// happy-dom does not lay anything out. Vuetify asks what is under a menu opened at a point, a moment after: without
// an answer the error comes after the test, and fails the run only when the machine is slow enough
document.elementsFromPoint = () => []
