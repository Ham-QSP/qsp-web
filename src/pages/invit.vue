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
  <v-container class="invit">
    <v-card max-width="600" class="mx-auto">
      <v-card-title>Station invitation</v-card-title>
      <v-card-text>
        <v-progress-circular v-if="state === 'loading'" indeterminate />

        <v-alert v-else-if="state === 'missing'" type="warning" variant="tonal">
          No invitation code. Open the link you received.
        </v-alert>

        <v-alert v-else-if="state === 'invalid'" type="error" variant="tonal">
          This invitation is no longer valid.
        </v-alert>

        <template v-else-if="state === 'signedOut'">
          <p v-if="preview" class="mb-4">
            <strong>{{ preview.createdBy }}</strong> invites you to join the station
            <strong>{{ preview.stationQrz }}</strong>.
            Sign in, or sign up, to accept it.
          </p>
          <p v-else class="mb-4">
            You have been invited to join a station. Sign in, or sign up, to see the invitation and accept it.
          </p>
        </template>

        <template v-else-if="detail">
          <p class="mb-2">
            <strong>{{ detail.createdBy }}</strong> invites you to join the station
            <strong>{{ detail.stationQrz }}</strong>
            <span v-if="detail.stationDescription"> ({{ detail.stationDescription }})</span>
            as <strong>{{ roleText(detail.role) }}</strong>.
          </p>
          <p v-if="detail.currentRole" class="mb-2">
            You are already {{ roleText(detail.currentRole) }} of this station. Accepting never lowers a role.
          </p>
          <p class="text-medium-emphasis">Valid until {{ new Date(detail.expiresAt).toLocaleString() }}.</p>
        </template>

        <v-alert v-if="errorMessage" type="error" variant="tonal" class="mt-4">{{ errorMessage }}</v-alert>
      </v-card-text>

      <v-card-actions v-if="state === 'signedOut'">
        <v-btn
          color="primary"
          variant="flat"
          @click="authent.login()"
        >
          Sign in
        </v-btn>
        <v-btn
          variant="outlined"
          @click="authent.login('create', code ?? undefined)"
        >
          Sign up
        </v-btn>
      </v-card-actions>
      <v-card-actions v-else-if="state === 'ready'">
        <v-btn variant="text" :disabled="busy" @click="decline">Decline</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" @click="accept">Accept</v-btn>
      </v-card-actions>
      <v-card-actions v-else-if="state === 'invalid' || state === 'missing'">
        <v-btn variant="text" to="/">Home</v-btn>
      </v-card-actions>
    </v-card>
  </v-container>
</template>

<script lang="ts" setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import type {InvitationDetail, InvitationPreview} from '@/components/settings/station/Invitation'
import {roleTitle, type StationRole} from '@/components/settings/station/Station'
import {clearInvitationCode, readInvitationCode} from '@/utils/invitationCode'

definePage({meta: {requiresAuth: false}})

type PageState = 'loading' | 'missing' | 'signedOut' | 'ready' | 'invalid'

const router = useRouter()
const authent = useAuthentStore()
const stations = useStationsStore()

const code = ref<string | null>(null)
const detail = ref<InvitationDetail | null>(null)
const preview = ref<InvitationPreview | null>(null)
const state = ref<PageState>('loading')
const busy = ref(false)
const errorMessage = ref('')
const signedIn = computed(() => authent.isAuthenticated())

function roleText(role: StationRole): string {
  return role === 'OWNER' ? 'an owner' : `a ${roleTitle(role).toLowerCase()}`
}

function status(error: unknown): number | undefined {
  return (error as { response?: { status?: number } }).response?.status
}

function forgetCode() {
  clearInvitationCode(sessionStorage)
  code.value = null
}

async function load() {
  errorMessage.value = ''
  if (code.value === null) {
    state.value = 'missing'
    return
  }
  if (!signedIn.value) {
    detail.value = null
    preview.value = null
    state.value = 'signedOut'
    try {
      preview.value = await stations.previewInvitation(code.value)
    } catch (error) {
      if (status(error) === 404) {
        forgetCode()
        state.value = 'invalid'
      }
      // Any other failure: keep the generic text, the sign in still works.
    }
    return
  }
  state.value = 'loading'
  try {
    detail.value = await stations.lookupInvitation(code.value)
    state.value = 'ready'
  } catch (error) {
    if (status(error) === 404) {
      forgetCode()
      state.value = 'invalid'
    } else {
      state.value = 'ready'
      errorMessage.value = 'Unable to load the invitation, try again later'
    }
  }
}

async function accept() {
  if (code.value === null) return
  busy.value = true
  errorMessage.value = ''
  try {
    const station = await stations.acceptInvitation(code.value)
    forgetCode()
    await router.push(`/settings/station/${station.id}`)
  } catch (error) {
    if (status(error) === 404) {
      forgetCode()
      state.value = 'invalid'
    } else if (status(error) === 409) {
      errorMessage.value = 'This invitation was already accepted, or the station has no place left.'
    } else {
      errorMessage.value = 'Unable to accept the invitation, try again later'
    }
  } finally {
    busy.value = false
  }
}

async function decline() {
  if (code.value === null) return
  busy.value = true
  errorMessage.value = ''
  try {
    await stations.declineInvitation(code.value)
    forgetCode()
    await router.push('/')
  } catch (error) {
    if (status(error) === 404) {
      forgetCode()
      state.value = 'invalid'
    } else {
      errorMessage.value = 'Unable to decline the invitation, try again later'
    }
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  code.value = readInvitationCode(window.location.search, sessionStorage)
  await authent.whenReady()
  await load()
})

// The login happens in a popup: reload the detail when it completes.
watch(signedIn, (value, previous) => {
  if (value !== previous && code.value !== null) void load()
})
</script>
