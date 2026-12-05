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
<script setup lang="ts">
import {storeToRefs} from 'pinia'
import {usePreferencesStore} from '@/stores/preferences'
import {outputLabel} from '@/preferences/audioOutputChoice'

const preferencesStore = usePreferencesStore()
const {presentOutputs, activeOutputId, knownOutputs, labelsAvailable, permissionDenied, sinkSupported} = storeToRefs(preferencesStore)

const outputItems = computed(() => [
  {title: 'Défaut du système', value: ''},
  ...presentOutputs.value.map(output => ({title: outputLabel(output, knownOutputs.value), value: output.deviceId})),
])

onMounted(() => preferencesStore.refreshDevices())
</script>

<template>
  <v-card-title>Préférences</v-card-title>
  <v-card-text>
    <v-alert
      v-if="!sinkSupported"
      class="mb-4"
      type="info"
      variant="tonal"
      text="Ce navigateur ne permet pas de choisir la sortie audio."
    />
    <v-alert
      v-else-if="!labelsAvailable"
      class="mb-4"
      type="info"
      variant="tonal"
      text="Le navigateur masque le nom des périphériques audio tant que l'accès ne leur est pas autorisé."
    >
      <v-btn
        class="mt-2"
        variant="outlined"
        @click="preferencesStore.requestDevicePermission()"
      >
        Autoriser l'accès aux périphériques
      </v-btn>
      <div
        v-if="permissionDenied"
        class="mt-2"
      >
        Accès refusé, à autoriser dans les réglages du navigateur.
      </div>
    </v-alert>
    <v-select
      label="Sortie audio"
      :items="outputItems"
      :model-value="activeOutputId"
      :disabled="!sinkSupported"
      @update:model-value="preferencesStore.chooseOutput($event)"
    />
  </v-card-text>
</template>
