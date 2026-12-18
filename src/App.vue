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
      <v-app-bar-title>
        <router-link
          to="/"
          class="text-decoration-none text-high-emphasis"
        >
          QSP
        </router-link>
      </v-app-bar-title>

      <template #append>
        <v-btn
          to="/rig"
          :disabled="!authentStore.isAuthenticated()"
        >
          Rig
        </v-btn>
        <DocsButton />
        <v-divider vertical />
        <AgentButton />
        <v-divider vertical />
        <LoginButton />
      </template>
    </v-app-bar>
    <!-- The layout of the page: its v-main and the footer -->
    <router-view />
  </v-app>
</template>

<script lang="ts" setup>
import {useInputDispatcherStore} from '@/stores/inputDispatcher'
import {usePreferencesStore} from '@/stores/preferences'
import {useAuthentStore} from '@/stores/authent'
import {useOnlineAgentsStore} from '@/stores/onlineAgents'

const inputDispatcherStore = useInputDispatcherStore()
const authentStore = useAuthentStore()
const onlineAgentsStore = useOnlineAgentsStore()

// The online agents are followed while the user is signed in
watch(() => authentStore.isAuthenticated(), (authenticated) => {
  if (authenticated) onlineAgentsStore.start()
  else onlineAgentsStore.stop()
}, {immediate: true})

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

.v-divider
  color: rgb(var(--v-border-color))
</style>
