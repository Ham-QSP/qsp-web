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
        <v-btn to="/rig">
          Rig
        </v-btn>
        <!-- Not on a phone, where the bar is full: the home page has "Read the docs" -->
        <v-btn
          class="d-none d-sm-flex"
          :href="docsHome"
        >
          Docs
        </v-btn>
        <v-divider vertical />
        <AgentButton />
        <v-divider vertical />
        <LoginButton />
      </template>
    </v-app-bar>
    <v-main>
      <router-view />
    </v-main>
  </v-app>
</template>

<script lang="ts" setup>
import {useInputDispatcherStore} from '@/stores/inputDispatcher'
import {usePreferencesStore} from '@/stores/preferences'
import {useAuthentStore} from '@/stores/authent'
import {docUrl} from '@/home/docs'

const docsHome = docUrl(useAuthentStore().config.docUrl)
const inputDispatcherStore = useInputDispatcherStore()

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
