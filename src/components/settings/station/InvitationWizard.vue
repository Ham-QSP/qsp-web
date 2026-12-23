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
import {
  emptyInvitationForm,
  type Invitation,
  type InvitationForm,
  type InvitationKind,
  type InvitationLimits,
  invitationCreateBody,
  validateInvitationForm,
  durationHours,
} from '@/components/settings/station/Invitation'
import {stationErrorText, type StationRole} from '@/components/settings/station/Station'

/** Invites someone to a station: by email, or by a link to share. */
const props = defineProps<{ stationId: string }>()
const open = defineModel<boolean>({required: true})
const emit = defineEmits<{ created: [invitation: Invitation] }>()

const stationsStore = useStationsStore()

const roles: { title: string, value: StationRole }[] = [
  {title: 'Owner', value: 'OWNER'},
  {title: 'Member', value: 'MEMBER'},
]

const step = ref(1)
const form = ref<InvitationForm>(emptyInvitationForm('EMAIL'))
const limits = ref<InvitationLimits | null>(null)
const created = ref<Invitation | null>(null)
const saving = ref(false)
const copied = ref(false)
const errorMessage = ref('')

const problem = computed(() => (limits.value === null ? 'Limits not loaded' : validateInvitationForm(form.value, limits.value)))
const maxDays = computed(() => (limits.value === null ? undefined : Math.floor(durationHours(limits.value.maxValidity) / 24)))

watch(open, async (isOpen) => {
  if (!isOpen) return
  step.value = 1
  form.value = emptyInvitationForm('EMAIL')
  created.value = null
  copied.value = false
  errorMessage.value = ''
  try {
    limits.value = await stationsStore.getInvitationLimits(props.stationId)
  } catch (error) {
    limits.value = null
    errorMessage.value = `Unable to load the limits: ${stationErrorText(error)}`
  }
})

function choose(kind: InvitationKind) {
  form.value = emptyInvitationForm(kind)
  errorMessage.value = ''
  step.value = 2
}

async function create() {
  if (problem.value !== null) return

  saving.value = true
  errorMessage.value = ''
  try {
    const invitation = await stationsStore.createInvitation(props.stationId, invitationCreateBody(form.value))
    emit('created', invitation)
    if (invitation.kind === 'LINK') {
      created.value = invitation
      step.value = 3
    } else {
      open.value = false
    }
  } catch (error) {
    errorMessage.value = stationErrorText(error)
  } finally {
    saving.value = false
  }
}

async function copy() {
  if (!created.value?.url) return
  try {
    await navigator.clipboard.writeText(created.value.url)
    copied.value = true
  } catch {
    errorMessage.value = 'Unable to copy the link: select it and copy it by hand'
  }
}
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="520"
  >
    <v-card title="Invite someone">
      <v-card-text>
        <v-alert
          v-if="errorMessage"
          class="mb-4"
          type="error"
          variant="tonal"
          :text="errorMessage"
        />

        <template v-if="step === 1">
          <v-card
            class="mb-3"
            variant="outlined"
            prepend-icon="mdi-email-outline"
            title="Invitation by email"
            subtitle="Sends a link to a person, who joins with their own account."
            :disabled="limits === null"
            @click="choose('EMAIL')"
          />
          <v-card
            variant="outlined"
            prepend-icon="mdi-link-variant"
            title="Invitation by link"
            subtitle="A link you share yourself, usable by several people."
            :disabled="limits === null"
            @click="choose('LINK')"
          />
        </template>

        <v-form
          v-else-if="step === 2"
          @submit.prevent="create"
        >
          <template v-if="form.kind === 'EMAIL'">
            <v-text-field
              v-model="form.callsign"
              label="Callsign"
              autofocus
            />
            <v-text-field
              v-model="form.email"
              label="Email"
              type="email"
            />
          </template>
          <template v-else>
            <v-text-field
              v-model.number="form.days"
              label="Validity (days)"
              type="number"
              min="1"
              :max="maxDays"
              :hint="maxDays === undefined ? '' : `Up to ${maxDays} days`"
              persistent-hint
            />
            <v-text-field
              v-model.number="form.maxUses"
              label="Maximum users"
              type="number"
              min="1"
              :max="limits?.maxUses"
              :hint="limits === null ? '' : `Up to ${limits.maxUses} users`"
              persistent-hint
            />
          </template>
          <v-select
            v-model="form.role"
            label="Role"
            :items="roles"
          />
          <p
            v-if="problem !== null && limits !== null"
            class="text-body-2 text-error"
          >
            {{ problem }}
          </p>
        </v-form>

        <template v-else>
          <p class="mb-2">
            Share this link. You can copy it again later from the list of invitations.
          </p>
          <v-text-field
            :model-value="created?.url"
            label="Invitation link"
            readonly
            hide-details
          />
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          v-if="step === 2"
          text="Back"
          @click="step = 1"
        />
        <v-btn
          v-if="step !== 3"
          text="Cancel"
          @click="open = false"
        />
        <v-btn
          v-if="step === 2"
          color="primary"
          :text="form.kind === 'EMAIL' ? 'Invite' : 'Create link'"
          :disabled="problem !== null"
          :loading="saving"
          @click="create"
        />
        <template v-if="step === 3">
          <v-btn
            color="primary"
            prepend-icon="mdi-content-copy"
            :text="copied ? 'Copied' : 'Copy'"
            @click="copy"
          />
          <v-btn
            text="Close"
            @click="open = false"
          />
        </template>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
