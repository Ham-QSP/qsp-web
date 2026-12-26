<!--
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
-->

<template>
  <v-app>
    <v-app-bar>
      <template
        v-if="authentStore.isAuthenticated()"
        #prepend
      >
        <v-app-bar-nav-icon
          aria-label="Main menu"
          @click="toggleMenu"
        />
      </template>
      <v-app-bar-title>
        <router-link
          to="/"
          class="text-decoration-none text-high-emphasis d-flex align-center home-link"
        >
          <AppLogo class="text-primary mr-2" />
          QSP
        </router-link>
      </v-app-bar-title>

      <template #append>
        <!-- Signed in, the docs are in the main menu -->
        <template v-if="!authentStore.isAuthenticated()">
          <DocsButton />
          <v-divider
            v-if="!xs"
            vertical
          />
        </template>
        <AgentButton />
        <LoginButton />
      </template>
    </v-app-bar>
    <MainMenu
      v-if="authentStore.isAuthenticated()"
      v-model:open="menuOpen"
    />
    <!-- The layout of the page: its v-main and the footer -->
    <router-view />
  </v-app>
</template>

<script lang="ts" setup>
import {useDisplay} from 'vuetify'
import {useDisplayStore} from '@/stores/display'
import {useInputDispatcherStore} from '@/stores/inputDispatcher'
import {usePreferencesStore} from '@/stores/preferences'
import {useAuthentStore} from '@/stores/authent'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'
import {useAgentConnectionStore} from '@/stores/AgentConnection'
import {useTransmitStore} from '@/stores/transmit'
import {ConnectionState} from '@/components/agent/Signaling'

const inputDispatcherStore = useInputDispatcherStore()
const authentStore = useAuthentStore()
const onlineAgentsStore = useOnlineAgentsStore()

/** The main menu open over the page, below md: not kept, unlike the width of the menu from md. */
const menuOpen = ref(false)

// The online agents are followed while the user is signed in
watch(() => authentStore.isAuthenticated(), (authenticated) => {
  if (authenticated) onlineAgentsStore.start()
  else {
    onlineAgentsStore.stop()
    // Signing in is a popup: without this, the overlay left open would come back with the menu
    menuOpen.value = false
  }
}, {immediate: true})

/** The last user signed in, whose connection to a radio stays when the session is lost. */
let lastUser: string | null = null
watch(() => authentStore.account?.name ?? null, (user) => {
  if (user === null) {
    // Nobody left to transmit for; the sound goes on until the connection is closed
    if (lastUser !== null) useTransmitStore().silence()
    return
  }
  // The rights of a connection are those of the user who opened it
  const agentConnectionStore = useAgentConnectionStore()
  if (lastUser !== null && user !== lastUser
    && agentConnectionStore.agentConnectionState.state !== ConnectionState.NOT_CONNECTED) {
    agentConnectionStore.disconnectFromAgent()
  }
  lastUser = user
}, {immediate: true})

const {xs, mdAndUp} = useDisplay()
const displayStore = useDisplayStore()

function toggleMenu() {
  if (mdAndUp.value) displayStore.setMenuExpanded(!displayStore.menuExpanded)
  else menuOpen.value = !menuOpen.value
}

function handleKeydown(event: KeyboardEvent) {
  inputDispatcherStore.dispatchKeyboardEvent(event)
}

onMounted(() => {
  void usePreferencesStore().start()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<style lang="sass">
.v-app-bar .v-btn, .v-app-bar .v-divider
  margin-left: 10px

// The bar of a phone is narrow: Vuetify's sm starts at 600 px
@media (max-width: 599.98px)
  .v-app-bar .v-btn
    margin-left: 4px

// As wide as its content, so that the rest of the bar is not a link
.home-link
  width: fit-content

.app-logo
  width: 32px
  height: 32px

.v-divider
  color: rgb(var(--v-border-color))
</style>
