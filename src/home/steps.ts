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
import {docUrl} from './docs.ts'

/** todo: to do now. done: greyed, already done. locked: needs the previous step. */
export type StepState = 'todo' | 'done' | 'locked'

export interface StepLink {
  label: string
  /** A button of the sign in flow. */
  action?: 'sign-in' | 'sign-up'
  /** A page of the portal. */
  to?: string
  /** A page of the documentation. */
  href?: string
  enabled: boolean
  hint?: string
}

/** An agent of the user, as listed in the "Register an agent" step. */
export interface StepAgent {
  id: string
  name: string
  /** Connected to the signaling server: green, otherwise red. */
  online: boolean
  /** Its page in the portal. */
  to: string
}

export interface GetStartedStep {
  id: 'sign-in' | 'add-agent' | 'open-rig'
  title: string
  description: string
  state: StepState
  links: StepLink[]
  /** A link to the documentation, written after the description. */
  doc?: {text: string; href: string}
  /** The agents already registered; they replace the register button. */
  agents?: StepAgent[]
}

export interface GetStartedInput {
  authenticated: boolean
  /** The documentation, see docUrl. */
  docBase?: string
  /** The stations of the user, when known. */
  stationIds?: string[]
  /** The agents of the user, when known. */
  agents?: StepAgent[]
}

const SIGN_IN_FIRST = 'Sign in first'

/** The three steps of "Get started", as they are shown to a visitor who is signed in or not. */
export function getStartedSteps({authenticated, docBase, stationIds, agents}: GetStartedInput): GetStartedStep[] {
  const stations = stationIds ?? []
  const agentPage = stations.length === 1 ? `/settings/station/${stations[0]}/agents/new` : '/settings/station'
  const needsSignIn = authenticated ? undefined : SIGN_IN_FIRST
  const registered = authenticated ? (agents ?? []) : []
  const next: StepState = authenticated ? 'todo' : 'locked'
  return [
    {
      id: 'sign-in',
      title: 'Sign in',
      description: 'Sign in with your QSP account, or create one.',
      state: authenticated ? 'done' : 'todo',
      links: [
        {label: 'Sign in', action: 'sign-in', enabled: !authenticated},
        {label: 'Sign up', action: 'sign-up', enabled: !authenticated},
      ],
    },
    {
      id: 'add-agent',
      title: 'Add your agent',
      description: 'Register the agent in the portal, then install it next to your rig.',
      // Done, as the sign in, once an agent is connected
      state: registered.some((agent) => agent.online) ? 'done' : next,
      links: [
        // Once an agent is registered, its list replaces the register button
        ...(registered.length > 0 ? [] : [{label: 'Register an agent', to: agentPage, enabled: authenticated, hint: needsSignIn}]),
      ],
      doc: {text: 'Read the documentation to set up an agent.', href: docUrl(docBase, 'getting-started/install-agent.html')},
      agents: registered,
    },
    {
      id: 'open-rig',
      title: 'Open the rig',
      description: 'Tune, change mode and band, and hear the band live.',
      state: next,
      links: [{label: 'Open the rig', to: '/rig', enabled: authenticated, hint: needsSignIn}],
    },
  ]
}
