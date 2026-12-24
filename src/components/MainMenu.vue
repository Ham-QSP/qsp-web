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
  <!-- From md, a rail on the side of the page that widens. Below, a menu that opens over the page.
       Touchless: a swipe from the left edge, or a drag on the rig display, must not open it -->
  <v-navigation-drawer
    :model-value="mdAndUp || open"
    :permanent="mdAndUp"
    :rail="rail"
    :temporary="!mdAndUp"
    touchless
    @update:model-value="overlayChanged"
  >
    <v-list nav>
      <v-list-item
        v-for="entry in entries"
        :key="entry.to"
        :to="entry.to"
        :title="entry.title"
        :prepend-icon="entry.icon"
        :active="isActiveEntry(entry, route.path)"
        @click="chosen"
      >
        <v-tooltip
          v-if="rail"
          activator="parent"
          location="end"
        >
          {{ entry.title }}
        </v-tooltip>
      </v-list-item>
    </v-list>

    <template #append>
      <v-list nav>
        <v-list-item
          :href="docsHome"
          target="_blank"
          rel="noopener noreferrer"
          title="Docs"
          prepend-icon="mdi-book-open-variant"
          @click="chosen"
        >
          <v-tooltip
            v-if="rail"
            activator="parent"
            location="end"
          >
            Docs
          </v-tooltip>
        </v-list-item>
      </v-list>
    </template>
  </v-navigation-drawer>
</template>

<script lang="ts" setup>
import {useDisplay} from 'vuetify'
import {homeConfig} from '@/home/config'
import {isActiveEntry, mainMenu} from '@/navigation/mainMenu'
import {useAuthentStore} from '@/stores/authent'
import {useDisplayStore} from '@/stores/display'

/** Whether the menu is open over the page, below md. From md it is always there. */
const open = defineModel<boolean>('open', {required: true})

const {mdAndUp} = useDisplay()
const route = useRoute()
const authentStore = useAuthentStore()
const displayStore = useDisplayStore()
const {docsHome} = homeConfig(authentStore.config)

const entries = computed(() => mainMenu(authentStore))
const rail = computed(() => mdAndUp.value && !displayStore.menuExpanded)

// An overlay left open would come back at the next crossing of the breakpoint
watch(mdAndUp, () => {
  open.value = false
})

// From md the drawer is not the one of `open`: closed, it would hide the rail
function overlayChanged(value: boolean) {
  if (!mdAndUp.value) open.value = value
}

function chosen() {
  // The keyboard shortcuts of the rig are those of the page: the menu does not keep the focus
  ;(document.activeElement as HTMLElement | null)?.blur()
  if (!mdAndUp.value) open.value = false
}
</script>
