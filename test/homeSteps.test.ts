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
import {getStartedSteps} from '../src/home/steps.ts'

const step = (steps: ReturnType<typeof getStartedSteps>, id: string) => {
  const found = steps.find((s) => s.id === id)
  assert.ok(found, 'step ' + id)
  return found
}

test('the steps are sign in, add an agent, open the rig, in that order', () => {
  assert.deepEqual(getStartedSteps({authenticated: false}).map((s) => s.id), ['sign-in', 'add-agent', 'open-rig'])
})

test('signed out: sign in and sign up are available and the next steps are locked', () => {
  const steps = getStartedSteps({authenticated: false})

  const signIn = step(steps, 'sign-in')
  assert.equal(signIn.state, 'todo')
  assert.deepEqual(signIn.links.map((l) => [l.action, l.enabled]), [['sign-in', true], ['sign-up', true]])
  assert.equal(step(steps, 'add-agent').state, 'locked')
  assert.equal(step(steps, 'open-rig').state, 'locked')
})

test('signed in: the first step is done and greyed, the buttons are disabled', () => {
  const steps = getStartedSteps({authenticated: true})

  const signIn = step(steps, 'sign-in')
  assert.equal(signIn.state, 'done')
  assert.ok(signIn.links.every((l) => !l.enabled))
  assert.equal(step(steps, 'add-agent').state, 'todo')
  assert.equal(step(steps, 'open-rig').state, 'todo')
})

test('adding an agent links to the documentation, which is always open, and to the portal, which needs a sign in', () => {
  const signedOut = step(getStartedSteps({authenticated: false, docBase: 'https://doc.example.org'}), 'add-agent')
  const [portal] = signedOut.links
  const doc = signedOut.doc!
  assert.equal(doc.href, 'https://doc.example.org/getting-started/install-agent.html')
  assert.equal(doc.text, 'Read the documentation to set up an agent.')
  assert.equal(portal.to, '/settings/station')
  assert.equal(portal.enabled, false)
  assert.equal(portal.hint, 'Sign in first')

  const signedIn = step(getStartedSteps({authenticated: true}), 'add-agent').links[0]
  assert.equal(signedIn.enabled, true)
  assert.equal(signedIn.hint, undefined)
})

test('with a single station the portal link goes straight to a new agent', () => {
  const link = step(getStartedSteps({authenticated: true, stationIds: ['abc']}), 'add-agent').links[0]
  assert.equal(link.to, '/settings/station/abc/agents/new')
})

test('with no or several stations the portal link lists the stations', () => {
  for (const stationIds of [[], ['a', 'b'], undefined]) {
    const link = step(getStartedSteps({authenticated: true, stationIds}), 'add-agent').links[0]
    assert.equal(link.to, '/settings/station')
  }
})

test('the rig is opened at /rig, once signed in', () => {
  const signedOut = step(getStartedSteps({authenticated: false}), 'open-rig').links[0]
  assert.equal(signedOut.to, '/rig')
  assert.equal(signedOut.enabled, false)
  const signedIn = step(getStartedSteps({authenticated: true}), 'open-rig').links[0]
  assert.equal(signedIn.enabled, true)
})

test('the only button of the agent step is Register an agent, the installation is a link of the text', () => {
  const labels = step(getStartedSteps({authenticated: true}), 'add-agent').links.map((l) => l.label)
  assert.deepEqual(labels, ['Register an agent'])
})

test('registered agents replace the register button, only for a signed in user', () => {
  const agents = [{id: 'a', name: 'A', online: true, to: '/settings/station/s/agents/a'}]

  const signedIn = step(getStartedSteps({authenticated: true, agents}), 'add-agent')
  assert.deepEqual(signedIn.agents, agents)
  assert.deepEqual(signedIn.links, [])

  const signedOut = step(getStartedSteps({authenticated: false, agents}), 'add-agent')
  assert.deepEqual(signedOut.agents, [])
  assert.deepEqual(signedOut.links.map((l) => l.label), ['Register an agent'])
})

test('the agent step is done once one of the agents is online', () => {
  const agent = (online: boolean) => ({id: 'a', name: 'A', online, to: '/settings/station/s/agents/a'})

  assert.equal(step(getStartedSteps({authenticated: true, agents: [agent(false)]}), 'add-agent').state, 'todo')
  assert.equal(
    step(getStartedSteps({authenticated: true, agents: [agent(false), agent(true)]}), 'add-agent').state,
    'done',
  )
  assert.equal(step(getStartedSteps({authenticated: false, agents: [agent(true)]}), 'add-agent').state, 'locked')
  assert.equal(step(getStartedSteps({authenticated: true, agents: [agent(true)]}), 'open-rig').state, 'todo')
})
