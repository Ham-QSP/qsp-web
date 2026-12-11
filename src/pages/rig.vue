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
  <div class="rig">
    <TransceiverControl />
    <v-overlay
      :model-value="overlay !== null"
      contained
      persistent
      no-click-animation
      class="align-center justify-center"
      scrim="black"
    >
      <v-card
        v-if="overlay"
        class="text-center pa-4"
        max-width="480"
      >
        <v-icon
          v-if="overlay.steps.length === 0"
          icon="mdi-radio-off"
          size="40"
          color="warning"
          class="mb-2"
        />
        <v-card-title class="text-wrap">
          {{ overlay.title }}
        </v-card-title>
        <div
          v-if="overlay.steps.length > 0"
          class="steps d-flex justify-center ga-6 my-3"
        >
          <div
            v-for="step in overlay.steps"
            :key="step.key"
            :class="['step', `step-${step.status}`]"
            :title="`${step.label}: ${step.status}`"
          >
            <v-icon
              :icon="step.status === 'failed' ? 'mdi-alert-circle' : step.icon"
              :color="stepColor(step.status)"
              size="36"
            />
            <div class="text-caption mt-1">
              {{ step.label }}
            </div>
          </div>
        </div>
        <v-card-text>
          {{ overlay.text }}
        </v-card-text>
        <v-card-actions
          v-if="overlay.showGetStarted"
          class="justify-center"
        >
          <v-btn
            to="/"
            variant="text"
          >
            Get started
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-overlay>
  </div>
</template>

<script lang="ts" setup>
  import {storeToRefs} from 'pinia'
  import {useRouter} from 'vue-router'
  import {useAgentConnectionStore} from '@/stores/AgentConnection'
  import {useAgentControlStore} from '@/stores/agentControl'
  import {useAuthentStore} from '@/stores/authent'
  import {rigOverlay, type StepStatus} from '@/rig/rigOverlay'
  import {SIGNED_OUT_REDIRECT} from '@/router/access'

  definePage({meta: {requiresAuth: true}})

  const {agentConnectionState} = storeToRefs(useAgentConnectionStore())
  const {transceiverCapabilities} = storeToRefs(useAgentControlStore())
  const overlay = computed(() => rigOverlay({
    state: agentConnectionState.value.state,
    agentName: agentConnectionState.value.agent?.name ?? null,
    ...agentConnectionState.value.progress,
    transceiverReady: transceiverCapabilities.value !== null,
  }))

  function stepColor(status: StepStatus): string | undefined {
    if (status === 'done') return 'success'
    if (status === 'active') return 'primary'
    if (status === 'failed') return 'error'
    return undefined
  }

  // Signing out on the page leaves it, as opening it signed out does
  const authentStore = useAuthentStore()
  const router = useRouter()
  watch(() => authentStore.isAuthenticated(), (authenticated) => {
    if (!authenticated) void router.replace(SIGNED_OUT_REDIRECT)
  })
</script>

<style scoped lang="sass">
.rig
  position: relative
  height: 100%
  min-height: calc(100vh - 64px)

.step
  display: flex
  flex-direction: column
  align-items: center
  min-width: 72px

// Not started: grey and faded
.step-pending
  filter: grayscale(1)
  opacity: 0.38

// Under way: pulses
.step-active .v-icon
  animation: step-pulse 1.2s ease-in-out infinite

@keyframes step-pulse
  0%, 100%
    transform: scale(1)
    opacity: 1
  50%
    transform: scale(1.15)
    opacity: 0.55

@media (prefers-reduced-motion: reduce)
  .step-active .v-icon
    animation: none
</style>
