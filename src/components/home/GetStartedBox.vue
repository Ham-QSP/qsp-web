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
  <v-container
    id="get-started"
    max-width="1100"
    class="get-started"
  >
    <h2 class="text-h4 font-weight-bold mb-6">
      Get started
    </h2>
    <v-card variant="outlined">
      <v-list lines="three">
        <v-list-item
          v-for="(step, index) in steps"
          :key="step.id"
          :class="['step', `step--${step.state}`]"
          :data-step="step.id"
        >
          <template #prepend>
            <v-avatar
              :color="step.state === 'done' ? 'success' : 'primary'"
              :variant="step.state === 'locked' ? 'tonal' : 'flat'"
              size="36"
              class="mr-4"
            >
              <v-icon
                v-if="step.state === 'done'"
                icon="mdi-check"
              />
              <span v-else>{{ index + 1 }}</span>
            </v-avatar>
          </template>

          <v-list-item-title class="text-h6">
            {{ step.title }}
          </v-list-item-title>
          <v-list-item-subtitle class="mb-3 step-description">
            {{ step.description }}
            <a
              v-if="step.doc"
              :href="step.doc.href"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary"
            >{{ step.doc.text }}</a>
          </v-list-item-subtitle>

          <div
            v-if="step.agents?.length"
            class="d-flex flex-column ga-2 mb-3"
          >
            <v-chip
              v-for="agent in step.agents"
              :key="agent.id"
              :to="agent.to"
              :color="agent.online ? 'success' : 'error'"
              :prepend-icon="agent.online ? 'mdi-circle' : 'mdi-circle-outline'"
              :data-agent="agent.id"
              :data-online="agent.online"
              class="align-self-start"
              variant="tonal"
            >
              {{ agent.name }} — {{ agent.online ? 'Online' : 'Offline' }}
            </v-chip>
          </div>

          <div class="d-flex flex-wrap align-center ga-3">
            <div
              v-for="link in step.links"
              :key="link.label"
              class="d-flex flex-column"
            >
              <v-btn
                :color="link.action === 'sign-in' ? 'primary' : undefined"
                :variant="link.action === 'sign-in' ? 'flat' : 'outlined'"
                :disabled="!link.enabled"
                :to="link.to"
                :href="link.href"
                @click="onAction(link.action)"
              >
                {{ link.label }}
              </v-btn>
              <span
                v-if="link.hint && !link.enabled"
                class="text-caption text-medium-emphasis mt-1"
              >{{ link.hint }}</span>
            </div>
          </div>
        </v-list-item>
      </v-list>
    </v-card>
  </v-container>
</template>

<script lang="ts" setup>
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {createGetStarted} from '@/home/getStarted'

const {steps, authenticated, loadStations, onAction} = createGetStarted(useAuthentStore(), useStationsStore())

onMounted(loadStations)
watch(authenticated, loadStations)
</script>

<style scoped lang="sass">
.get-started
  // below the fixed application bar when reached by the "Get started" button
  scroll-margin-top: 72px

// Greyed: already done
.step--done
  opacity: 0.5

.step-description
  white-space: normal
</style>
