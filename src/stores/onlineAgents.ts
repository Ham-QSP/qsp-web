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

import {defineStore} from 'pinia'
import type {AgentSessionDetail} from '@/components/agent/Signaling'
import {useAuthentStore} from '@/stores/authent'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {EventStreamRefused, streamEvents} from '@/utils/eventStream'

/** The name of the events of the signaling server that carry the list of the online agents. */
const ONLINE_AGENTS_EVENT = 'agents'

/**
 * The online agents of the signed in user, kept up to date by the event stream of the signaling server
 * (GET /agent/online as text/event-stream).
 */
export const useOnlineAgentsStore = defineStore('onlineAgents', {
  state: () => ({
    agents: [] as AgentSessionDetail[],
    /** The stream gave the list and is open: `agents` is up to date. */
    live: false,
    controller: null as AbortController | null,
  }),
  actions: {
    /** Starts following the online agents; does nothing when it already does. */
    start() {
      if (this.controller) return
      const controller = new AbortController()
      this.controller = controller
      const authentStore = useAuthentStore()

      streamEvents({
        url: this.config.signalingServerPrefix + '/agent/online',
        signal: controller.signal,
        // Asked at each connection: a reconnection gets a valid token, refreshed when needed
        headers: async () => {
          const token = await authentStore.acquireOrRefreshToken()
          return token ? {Authorization: `Bearer ${token}`} : {}
        },
        onEvent: (event) => {
          if (event.event !== ONLINE_AGENTS_EVENT) return
          this.agents = JSON.parse(event.data) as AgentSessionDetail[]
          this.live = true
        },
        onDisconnect: (error, retryInMs) => {
          this.live = false
          console.debug(`Online agents: stream lost (${String(error)}), again in ${Math.round(retryInMs)} ms`)
        },
      }).catch((error: unknown) => {
        if (error instanceof EventStreamRefused) console.info('Online agents: ' + error.message)
        else console.error('Online agents: stream stopped', error)
      }).finally(() => {
        if (this.controller === controller) this.reset()
      })
    },
    /** Loads the list when the stream does not keep it up to date (a server without the stream, a lost stream). */
    async refresh() {
      if (this.live) return
      try {
        const agents = await useAgentConnectionStore().getOnlineAgents()
        if (!this.live) this.agents = agents
      } catch (error) {
        console.warn('Online agents: unable to load the list', error)
      }
    },
    /** Stops following the online agents, on sign out. */
    stop() {
      this.controller?.abort()
      this.reset()
    },
    reset() {
      this.controller = null
      this.agents = []
      this.live = false
    },
  },
})
