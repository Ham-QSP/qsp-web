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
import {deviceLabel} from '@/preferences/audioDeviceChoice'
import MicrophoneTest from '@/components/settings/preferences/MicrophoneTest.vue'

const preferencesStore = usePreferencesStore()
const {
  presentOutputs, activeOutputId, knownOutputs, presentInputs, activeInputId, knownInputs,
  labelsAvailable, permissionDenied, sinkSupported,
} = storeToRefs(preferencesStore)

const outputItems = computed(() => [
  {title: 'System default', value: ''},
  ...presentOutputs.value.map(output => ({title: deviceLabel(output, knownOutputs.value), value: output.deviceId})),
])

const inputItems = computed(() => [
  {title: 'System default', value: ''},
  ...presentInputs.value.map(input => ({title: deviceLabel(input, knownInputs.value), value: input.deviceId})),
])

onMounted(() => preferencesStore.refreshDevices())
</script>

<template>
  <v-card-title>Preferences</v-card-title>
  <v-card-text>
    <v-alert
      v-if="!sinkSupported"
      class="mb-4"
      type="info"
      variant="tonal"
      text="This browser does not allow choosing the audio output."
    />
    <v-alert
      v-if="!labelsAvailable"
      class="mb-4"
      type="info"
      variant="tonal"
      text="The browser hides the names of audio devices until access to them is granted."
    >
      <v-btn
        class="mt-2"
        variant="outlined"
        @click="preferencesStore.requestDevicePermission()"
      >
        Allow access to devices
      </v-btn>
      <div
        v-if="permissionDenied"
        class="mt-2"
      >
        Access denied. Allow it in the browser settings.
      </div>
    </v-alert>
    <v-select
      label="Audio output"
      :items="outputItems"
      :model-value="activeOutputId"
      :disabled="!sinkSupported"
      @update:model-value="preferencesStore.chooseOutput($event)"
    />
    <v-select
      label="Microphone"
      :items="inputItems"
      :model-value="activeInputId"
      @update:model-value="preferencesStore.chooseInput($event)"
    />
    <MicrophoneTest />
  </v-card-text>
</template>
