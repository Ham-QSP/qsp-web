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
    <TransceiverControl :covered="overlay !== null" />
    <v-alert
      v-if="notice"
      :key="notice.id"
      class="mx-4 mb-4"
      type="warning"
      variant="tonal"
      closable
      @click:close="notice = null"
    >
      {{ notice.text }}
    </v-alert>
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
        class="connection-card text-center pa-4"
      >
        <v-icon
          :icon="connecting ? 'mdi-radio' : 'mdi-radio-off'"
          size="40"
          :color="connecting ? 'primary' : 'warning'"
          class="align-self-center mb-2"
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
        <v-card-text class="overlay-text">
          {{ overlay.text }}
        </v-card-text>
        <div
          v-if="overlay.action"
          class="px-4 pb-2"
        >
          <v-select
            v-if="overlay.action === 'choose-agent'"
            :items="agents"
            item-title="name"
            item-value="id"
            return-object
            :model-value="null"
            label="Online agents"
            prepend-inner-icon="mdi-radio"
            variant="outlined"
            hide-details
            @update:model-value="connect"
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item
                v-bind="itemProps"
                :subtitle="item.description ?? undefined"
              />
            </template>
          </v-select>
          <div
            v-else-if="overlay.action === 'audio-error'"
            class="d-flex justify-center ga-3"
          >
            <v-btn
              class="text-none"
              variant="outlined"
              @click="agentConnectionStore.disconnectFromAgent()"
            >
              Disconnect
            </v-btn>
            <v-btn
              class="text-none"
              color="primary"
              variant="flat"
              :disabled="!overlay.canContinue"
              @click="agentConnectionStore.continueWithoutAudio()"
            >
              Continue without audio
            </v-btn>
          </div>
          <v-btn
            v-else
            :to="settingsPage"
            class="set-up-agent text-none"
            variant="outlined"
            prepend-icon="mdi-cog"
            append-icon="mdi-chevron-right"
            block
          >
            Set up an agent in the station settings
          </v-btn>
        </div>
      </v-card>
    </v-overlay>
  </div>
</template>

<script lang="ts" setup>
  import {storeToRefs} from 'pinia'
  import {onBeforeRouteLeave, useRouter} from 'vue-router'
  import {useAgentConnectionStore} from '@/stores/AgentConnection'
  import {useAgentControlStore} from '@/stores/agentControl'
  import {useAuthentStore} from '@/stores/authent'
  import {useOnlineAgentsStore} from '@/stores/onlineAgents'
  import {useStationsStore} from '@/stores/stations'
  import {useTransmitStore} from '@/stores/transmit'
  import {endMessage, isRefusal} from '@/rig/transmitControls'
  import {agentSettingsPage, isConnecting, rigOverlay, stepColor} from '@/rig/rigOverlay'
  import {type AgentSessionDetail, ConnectionState} from '@/components/agent/Signaling'
  import {SIGNED_OUT_REDIRECT} from '@/router/access'

  definePage({meta: {requiresAuth: true}})

  const agentConnectionStore = useAgentConnectionStore()
  const {agentConnectionState} = storeToRefs(agentConnectionStore)
  const agentControlStore = useAgentControlStore()
  const {transceiverCapabilities, subsystems} = storeToRefs(agentControlStore)
  const onlineAgentsStore = useOnlineAgentsStore()
  const {agents} = storeToRefs(onlineAgentsStore)

  // The agents of the stations are set up in their settings; the stations are needed for the link
  const stationIds = ref<string[]>([])
  const settingsPage = computed(() => agentSettingsPage(stationIds.value))
  onMounted(async () => {
    void onlineAgentsStore.refresh()
    try {
      stationIds.value = (await useStationsStore().getStations()).map((station) => station.id)
    } catch (error) {
      console.warn('Rig: unable to load the stations', error)
    }
  })

  function connect(agent: AgentSessionDetail | null) {
    if (!agent) return
    // After a failed connection, the old one is closed first
    if (agentConnectionState.value.state !== ConnectionState.NOT_CONNECTED) agentConnectionStore.disconnectFromAgent()
    agentConnectionStore.connectToAgent(agent)
  }
  const overlay = computed(() => rigOverlay({
    state: agentConnectionState.value.state,
    agentName: agentConnectionState.value.agent?.name ?? null,
    ...agentConnectionState.value.progress,
    transceiverReady: transceiverCapabilities.value !== null,
    agentsOnline: agents.value.length,
    transceiverStatus: subsystems.value.statuses?.transceiver ?? null,
    audioStatus: subsystems.value.statuses?.audio ?? null,
  }))

  // A connection under way, with no failed step: the radio shows without its bar
  const connecting = computed(() => {
    return isConnecting(overlay.value, agentConnectionState.value.progress.audioErrorDismissed)
  })

  // Why a transmission was refused or cut. Under the display, so that the TX badge does not move under the finger
  const transmitStore = useTransmitStore()
  const notice = ref<{id: number, text: string} | null>(null)
  let lastNotice = 0
  function notify(text: string | null) {
    // A new id for each message: the same one again shows again, even when it was closed
    notice.value = text === null ? null : {id: ++lastNotice, text}
  }
  // Not batched, so that the same message twice is seen twice
  watch(() => transmitStore.error, notify, {flush: 'sync'})
  watch(() => agentControlStore.transmitStatus, (status, before) => {
    if (status.end === null) return
    // The end of the transmission of another client is not for this one, but a refusal always is
    const text = before.own || isRefusal(status.end) ? endMessage(status.end) : null
    if (text !== null) notify(text)
  }, {flush: 'sync'})
  watch(() => agentControlStore.dataChannel, (channel) => {
    if (channel !== null) notify(null)
  })
  // The connection card covers the TX badge: nothing latched must go on under it
  watch(() => overlay.value !== null, (covered) => {
    if (covered) transmitStore.stopNow()
  })
  // Before the next page, whose code may take time to come
  onBeforeRouteLeave(() => transmitStore.stopNow())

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
  // Keeps the z-index of the connection card inside the page: below the main menu open over it
  isolation: isolate
  height: 100%
  // The height between the application bar, which Vuetify gives to v-main, and the footer (40 px, AppFooter.vue)
  min-height: calc(100dvh - var(--v-layout-top, 0px) - 40px)

// The text keeps its line breaks
.overlay-text
  white-space: pre-line

// The same shape as the list of the agents, in place of it
.set-up-agent
  height: 56px !important
  justify-content: flex-start

.set-up-agent :deep(.v-btn__append)
  margin-inline-start: auto

// A fixed width and a minimal height, so that the card keeps its size when the steps of the connection show;
// the content is centered in the height
.connection-card
  width: min(540px, calc(100vw - 32px))
  min-height: 300px
  display: flex
  flex-direction: column
  justify-content: center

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
