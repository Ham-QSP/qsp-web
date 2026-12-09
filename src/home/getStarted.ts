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
import {computed, ref} from 'vue'
import {getStartedSteps, type StepAgent} from './steps.ts'

/** The part of the authentication store that the Get started box uses. */
export interface GetStartedAuthent {
  isAuthenticated(): boolean
  login(prompt?: 'create'): Promise<unknown>
  config: {docUrl?: string}
}

/** The part of the stations store that the Get started box uses. */
export interface GetStartedStations {
  getStations(): Promise<Array<{id: string}>>
  getStationAgents(stationId: string): Promise<Array<{id: string | null; displayName: string; sessionId: string | null}>>
}

/**
 * The state of the Get started box: the steps, which follow the sign in of the user, and what its buttons do.
 * The stores are passed in so that this runs, and is tested, without the application.
 */
export function createGetStarted(authent: GetStartedAuthent, stations: GetStartedStations) {
  const authenticated = computed(() => authent.isAuthenticated())
  const stationIds = ref<string[]>([])
  const agents = ref<StepAgent[]>([])

  // With a single station, "Add an agent" goes straight to it
  async function loadStations() {
    try {
      stationIds.value = authenticated.value ? (await stations.getStations()).map((station) => station.id) : []
    } catch {
      stationIds.value = []
    }
    await loadAgents()
  }

  // An agent is online when it has a session on the signaling server
  async function loadAgents() {
    try {
      const lists = await Promise.all(
        stationIds.value.map(async (stationId) =>
          (await stations.getStationAgents(stationId)).flatMap((agent) =>
            agent.id === null
              ? []
              : [{
                  id: agent.id,
                  name: agent.displayName || agent.id,
                  online: agent.sessionId !== null,
                  to: `/settings/station/${stationId}/agents/${agent.id}`,
                }],
          ),
        ),
      )
      agents.value = lists.flat()
    } catch {
      agents.value = []
    }
  }

  const steps = computed(() =>
    getStartedSteps({
      authenticated: authenticated.value,
      docBase: authent.config.docUrl,
      stationIds: stationIds.value,
      agents: agents.value,
    }),
  )

  function onAction(action?: 'sign-in' | 'sign-up') {
    if (action === 'sign-in') void authent.login()
    if (action === 'sign-up') void authent.login('create')
  }

  return {authenticated, steps, loadStations, onAction}
}
