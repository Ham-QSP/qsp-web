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

export interface GetStartedStep {
  id: 'sign-in' | 'add-agent' | 'open-rig'
  title: string
  description: string
  state: StepState
  links: StepLink[]
}

export interface GetStartedInput {
  authenticated: boolean
  /** The documentation, see docUrl. */
  docBase?: string
  /** The stations of the user, when known. */
  stationIds?: string[]
}

const SIGN_IN_FIRST = 'Sign in first'

/** The three steps of "Get started", as they are shown to a visitor who is signed in or not. */
export function getStartedSteps({authenticated, docBase, stationIds}: GetStartedInput): GetStartedStep[] {
  const stations = stationIds ?? []
  const agentPage = stations.length === 1 ? `/settings/station/${stations[0]}/agents/new` : '/settings/station'
  const needsSignIn = authenticated ? undefined : SIGN_IN_FIRST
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
      description: 'Install the agent next to your rig, then register it in the portal.',
      state: next,
      links: [
        {label: 'Install the agent', href: docUrl(docBase, 'getting-started/install-agent.html'), enabled: true},
        {label: 'Add an agent', to: agentPage, enabled: authenticated, hint: needsSignIn},
      ],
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
