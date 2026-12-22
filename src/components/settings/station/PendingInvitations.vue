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
import {useStationsStore} from '@/stores/stations'
import {type InvitationDetail, pendingLabel} from '@/components/settings/station/Invitation'
import {stationErrorText} from '@/components/settings/station/Station'

const emit = defineEmits<{ accepted: [] }>()

const stationsStore = useStationsStore()

const invitations = ref<InvitationDetail[]>([])
const busy = ref<string | null>(null)
const errorMessage = ref('')

function status(error: unknown): number | undefined {
  return (error as { response?: { status?: number } }).response?.status
}

async function load() {
  try {
    invitations.value = await stationsStore.getPendingInvitations()
  } catch {
    // The stations list does not depend on it: the section stays hidden
    invitations.value = []
  }
}

async function act(invitation: InvitationDetail, action: 'accept' | 'decline') {
  if (busy.value !== null) return
  busy.value = invitation.id
  errorMessage.value = ''
  try {
    if (action === 'accept') await stationsStore.acceptPending(invitation.id)
    else await stationsStore.declinePending(invitation.id)
    invitations.value = invitations.value.filter((i) => i.id !== invitation.id)
    if (action === 'accept') emit('accepted')
  } catch (error) {
    if (status(error) === 404) {
      errorMessage.value = 'This invitation is no longer valid'
      invitations.value = invitations.value.filter((i) => i.id !== invitation.id)
    } else {
      errorMessage.value = stationErrorText(error)
    }
  } finally {
    busy.value = null
  }
}

onMounted(load)
</script>

<template>
  <v-alert
    v-if="errorMessage"
    class="mb-2"
    type="error"
    variant="tonal"
    closable
    :text="errorMessage"
    @click:close="errorMessage = ''"
  />
  <v-list
    v-if="invitations.length > 0"
    class="mb-2"
    lines="two"
  >
    <v-list-subheader>Invitations</v-list-subheader>
    <v-list-item
      v-for="invitation in invitations"
      :key="invitation.id"
      :title="pendingLabel(invitation)"
      :subtitle="invitation.stationDescription"
      prepend-icon="mdi-email-outline"
    >
      <template #append>
        <v-btn
          class="mr-2"
          color="primary"
          :loading="busy === invitation.id"
          :disabled="busy !== null"
          @click="act(invitation, 'accept')"
        >
          Accept
        </v-btn>
        <v-btn
          variant="text"
          :disabled="busy !== null"
          @click="act(invitation, 'decline')"
        >
          Decline
        </v-btn>
      </template>
    </v-list-item>
  </v-list>
</template>
