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

type FakeAgent = {id: string | null; displayName: string; sessionId: string | null}

function fakes(
  stations: () => Promise<{id: string}[]> = () => Promise.resolve([]),
  agents: (stationId: string) => Promise<FakeAgent[]> = () => Promise.resolve([]),
) {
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
  return {signedIn, logins, getStarted: createGetStarted(authent, {getStations: stations, getStationAgents: agents})}
}

const agentLink = (steps: ReturnType<typeof createGetStarted>['steps']) =>
  steps.value.find((step) => step.id === 'add-agent')!.links[0]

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
    getStarted.steps.value[1].links[1].href,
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

const agentStep = (steps: ReturnType<typeof createGetStarted>['steps']) =>
  steps.value.find((step) => step.id === 'add-agent')!

test('the registered agents are listed, green when connected and red when not, instead of the register button', async () => {
  const {signedIn, getStarted} = fakes(
    () => Promise.resolve([{id: 's1'}]),
    () =>
      Promise.resolve([
        {id: 'a1', displayName: 'Shack', sessionId: 'session'},
        {id: 'a2', displayName: '', sessionId: null},
        {id: null, displayName: 'Unsaved', sessionId: null},
      ]),
  )
  signedIn.value = true

  await getStarted.loadStations()

  const step = agentStep(getStarted.steps)
  assert.deepEqual(step.agents, [
    {id: 'a1', name: 'Shack', online: true, to: '/settings/station/s1/agents/a1'},
    {id: 'a2', name: 'a2', online: false, to: '/settings/station/s1/agents/a2'},
  ])
  assert.deepEqual(step.links.map((link) => link.label), ['Install the agent'])
})

test('the agents of all the stations are listed', async () => {
  const {signedIn, getStarted} = fakes(
    () => Promise.resolve([{id: 's1'}, {id: 's2'}]),
    (stationId) => Promise.resolve([{id: 'agent-' + stationId, displayName: stationId, sessionId: null}]),
  )
  signedIn.value = true

  await getStarted.loadStations()

  assert.deepEqual(agentStep(getStarted.steps).agents?.map((agent) => agent.id), ['agent-s1', 'agent-s2'])
})

test('a failure to list the agents keeps the register button', async () => {
  const {signedIn, getStarted} = fakes(
    () => Promise.resolve([{id: 's1'}]),
    () => Promise.reject(new Error('offline')),
  )
  signedIn.value = true

  await getStarted.loadStations()

  assert.deepEqual(agentStep(getStarted.steps).links.map((link) => link.label), [
    'Register an agent',
    'Install the agent',
  ])
})
