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
import {storeToRefs} from "pinia";
import {useDisplay} from "vuetify";
import {type AgentSessionDetail, ConnectionState} from "@/components/agent/Signaling";
import {useAgentConnectionStore} from "@/stores/AgentConnection";
import {useAuthentStore} from "@/stores/authent";
import {useAgentControlStore} from "@/stores/agentControl";
import {useOnlineAgentsStore} from "@/stores/onlineAgents";
import {audioUnavailableLabel} from "@/rig/subsystemStatus";

const agentStore = useAgentConnectionStore()
const {agentConnectionState} = storeToRefs(agentStore)
const agentControlStore = useAgentControlStore()
const {transceiverCapabilities} = storeToRefs(agentControlStore)

const authentStore = useAuthentStore();

const onlineAgentsStore = useOnlineAgentsStore()
// Kept up to date by the event stream; loaded again at the opening of the menu while the stream is not open
const {agents: agentList} = storeToRefs(onlineAgentsStore)

const menu = ref(false)

const {xs} = useDisplay()

/** Signed out, the button stays as long as there is a connection to leave. */
const shown = computed(() => authentStore.isAuthenticated()
  || agentConnectionState.value.state !== ConnectionState.NOT_CONNECTED)

// A menu left open would pop open when the button comes back
watch(shown, (value) => {
  if (!value) menu.value = false
})

/** The name of the radio of the connection, null without one. */
const radioName = computed(() => agentConnectionState.value.state === ConnectionState.NOT_CONNECTED
  ? null
  : agentConnectionState.value.agent?.name ?? null)

const audioWarning = computed(
  () => audioUnavailableLabel(agentConnectionState.value.state, agentControlStore.subsystems))

async function loadRadios() {
  // Signed out, the menu only leaves the connection: the list cannot be asked without a token
  if (!authentStore.isAuthenticated()) return;
  await onlineAgentsStore.refresh();
}

const agentClick = async (agent: AgentSessionDetail) => {
  agentStore.connectToAgent(agent);
  menu.value = false
}

const disconnectClick = async () => {
  agentStore.disconnectFromAgent();
  menu.value = false;
}

</script>

<template>
  <!-- Carries the sound: mounted whatever the width of the window and the sign in -->
  <div id="remoteTracks" />
  <template v-if="shown">
    <v-menu
      v-model="menu"
      :close-on-content-click="false"
      location="bottom"
    >
      <template #activator="{ props: activatorProps }">
        <!-- On a phone, the warning makes the button wider than a round one -->
        <v-btn
          v-bind="activatorProps"
          :icon="xs && audioWarning === null"
          rounded="xl"
          :aria-label="`Radio: ${radioName ?? 'not connected'}`"
          :aria-describedby="audioWarning === null ? undefined : 'radio-audio-warning'"
          @click="loadRadios()"
        >
          <v-icon
            :icon="radioName === null ? 'mdi-radio-off' : 'mdi-radio'"
            :color="radioName === null ? undefined : 'primary'"
            :size="xs ? 'large' : undefined"
          />
          <div
            v-if="!xs"
            class="text-truncate ml-2"
            style="max-width: 180px"
          >
            {{ radioName ?? 'Not Connected' }}
          </div>
          <v-icon
            v-if="audioWarning !== null"
            id="radio-audio-warning"
            icon="mdi-volume-off"
            color="error"
            role="img"
            :aria-label="audioWarning"
            class="ml-2"
          >
            <v-tooltip
              activator="parent"
              location="bottom"
            >
              {{ audioWarning }}
            </v-tooltip>
          </v-icon>
        </v-btn>
      </template>

      <template #default>
        <v-card
          v-if="agentConnectionState.state === ConnectionState.NOT_CONNECTED"
        >
          <v-card-text
            id="login-popup"
          >
            <v-list lines="two">
              <v-list-item
                v-for="agent in agentList"
                :key="agent.id"
                :title="agent.name"
                :subtitle="agent.description"
                @click="agentClick(agent)"
              />
            </v-list>
            <v-list-item
              v-if="!agentList.length"
              title="No transceiver available"
              disabled />
          </v-card-text>

          <v-card-actions>
            <v-spacer />
            <v-btn
              text="Close"
              @click="menu = false"
            />
          </v-card-actions>
        </v-card>

        <v-card
          v-else
          :title="agentConnectionState.agent ? agentConnectionState.agent.name : '<Unknow>'"
        >
          <v-card-text
            id="radio-popup"
          >
            <span id="trx-brand">
              {{ transceiverCapabilities?.manufacturerName ?? '' }}
            </span>
            <span id="trx-model">
              {{ transceiverCapabilities?.modelName ?? '' }}
            </span>
          </v-card-text>

          <v-card-actions>
            <v-btn @click="disconnectClick" color="error">
              Disconnect
            </v-btn>
            <v-spacer />
            <v-btn
              text="Close"
              @click="menu = false"
            />
          </v-card-actions>
        </v-card>
      </template>
    </v-menu>
    <!-- Here rather than in the bar, to go and come with the button -->
    <v-divider
      v-if="!xs"
      vertical
    />
  </template>
</template>

<style scoped lang="sass">
#trx-brand
  font-size: 1.2rem
  font-weight: 600
  margin-right: 10px
</style>
