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
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ref} from 'vue'
import {createGetStarted} from '../src/home/getStarted.ts'

function fakes(stations: () => Promise<{id: string}[]> = () => Promise.resolve([])) {
  const signedIn = ref(false)
  const logins: Array<string | undefined> = []
  const authent = {
    isAuthenticated: () => signedIn.value,
    login: (prompt?: 'create') => {
      logins.push(prompt)
      return Promise.resolve()
    },
    config: {docUrl: 'https://doc.example.org'},
  }
  return {signedIn, logins, getStarted: createGetStarted(authent, {getStations: stations})}
}

const agentLink = (steps: ReturnType<typeof createGetStarted>['steps']) =>
  steps.value.find((step) => step.id === 'add-agent')!.links[1]

test('the steps follow the sign in of the user', () => {
  const {signedIn, getStarted} = fakes()
  assert.equal(getStarted.steps.value[0].state, 'todo')
  assert.equal(getStarted.authenticated.value, false)

  signedIn.value = true

  assert.equal(getStarted.steps.value[0].state, 'done')
  assert.equal(getStarted.authenticated.value, true)
})

test('the documentation link uses the configured documentation', () => {
  const {getStarted} = fakes()
  assert.equal(
    getStarted.steps.value[1].links[0].href,
    'https://doc.example.org/getting-started/install-agent.html',
  )
})

test('with a single station, adding an agent goes straight to it', async () => {
  const {signedIn, getStarted} = fakes(() => Promise.resolve([{id: 'abc'}]))
  signedIn.value = true

  await getStarted.loadStations()

  assert.equal(agentLink(getStarted.steps).to, '/settings/station/abc/agents/new')
})

test('the stations are not asked, and are forgotten, when the user is not signed in', async () => {
  let asked = 0
  const {signedIn, getStarted} = fakes(() => {
    asked++
    return Promise.resolve([{id: 'abc'}])
  })
  await getStarted.loadStations()
  assert.equal(asked, 0)

  signedIn.value = true
  await getStarted.loadStations()
  signedIn.value = false
  await getStarted.loadStations()
  assert.equal(agentLink(getStarted.steps).to, '/settings/station')
})

test('a failure to list the stations falls back to the list of stations', async () => {
  const {signedIn, getStarted} = fakes(() => Promise.reject(new Error('offline')))
  signedIn.value = true

  await getStarted.loadStations()

  assert.equal(agentLink(getStarted.steps).to, '/settings/station')
})

test('the buttons of the first step start the sign in or the sign up', () => {
  const {logins, getStarted} = fakes()

  getStarted.onAction('sign-in')
  getStarted.onAction('sign-up')
  getStarted.onAction(undefined)

  assert.deepEqual(logins, [undefined, 'create'])
})
