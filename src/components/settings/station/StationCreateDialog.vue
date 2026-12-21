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
import {useAuthentStore} from '@/stores/authent'
import {useStationsStore} from '@/stores/stations'
import {useUsersStore} from '@/stores/users'
import {
  defaultQrz,
  isValidQrz,
  matchesOwner,
  type OwnerChoice,
  ownerChoices,
  type Station,
  stationErrorText,
} from '@/components/settings/station/Station'

/**
 * Creates a station. An administrator chooses its owner. Any other user takes a station of their own: the station
 * is created, or the user becomes its owner when it exists.
 */
const props = defineProps<{ admin: boolean }>()
const open = defineModel<boolean>({required: true})
/** The owner is the user for a station of their own, the one the administrator chose otherwise. */
const emit = defineEmits<{ created: [station: Station, owner: string] }>()

const authentStore = useAuthentStore()
const stationsStore = useStationsStore()
const usersStore = useUsersStore()

const mainQRZ = ref('')
const description = ref('')
const owner = ref<string | null>(null)
/** The users an administrator can choose the owner among, loaded when the dialog opens. */
const owners = ref<OwnerChoice[]>([])
const loadingOwners = ref(false)
const saving = ref(false)
const errorMessage = ref('')

const username = computed(() => authentStore.account?.name ?? '')

const qrzRule = (value: string) => isValidQrz(value) || 'Capital letters, digits and _, up to 20 characters'
const ownerRule = (value: string | null) => !!value || 'Choose a user'
const ownerFilter = (_value: unknown, query: string, item?: { raw: OwnerChoice }) =>
  item !== undefined && matchesOwner(query, item.raw)
const ownerProps = (choice: OwnerChoice) => ({subtitle: choice.subtitle})

const canCreate = computed(() => isValidQrz(mainQRZ.value) && (!props.admin || !!owner.value))

watch(open, (isOpen) => {
  if (!isOpen) return
  mainQRZ.value = props.admin ? '' : defaultQrz(username.value)
  description.value = ''
  owner.value = props.admin ? username.value : null
  errorMessage.value = ''
  if (props.admin) loadOwners()
})

async function loadOwners() {
  loadingOwners.value = true
  try {
    owners.value = ownerChoices(await usersStore.getUsers())
  } catch (error) {
    errorMessage.value = `Unable to load the users: ${stationErrorText(error)}`
  } finally {
    loadingOwners.value = false
  }
}

async function create() {
  saving.value = true
  errorMessage.value = ''
  try {
    const station = props.admin
      ? await stationsStore.createStation({
        mainQRZ: mainQRZ.value,
        description: description.value,
        grants: [{subject: owner.value ?? '', role: 'OWNER'}],
      })
      : await stationsStore.takeOwnStation({description: description.value})
    open.value = false
    emit('created', station, props.admin ? owner.value ?? '' : username.value)
  } catch (error) {
    errorMessage.value = stationErrorText(error)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="480"
  >
    <v-card :title="admin ? 'New station' : 'Create my station'">
      <v-card-text>
        <v-form @submit.prevent="canCreate && create()">
          <v-alert
            v-if="errorMessage"
            class="mb-4"
            type="error"
            variant="tonal"
            :text="errorMessage"
          />
          <v-text-field
            :model-value="mainQRZ"
            label="Main QRZ"
            :rules="[qrzRule]"
            :readonly="!admin"
            :hint="admin ? '' : 'Your station is named like your account.'"
            persistent-hint
            @update:model-value="mainQRZ = ($event ?? '').toUpperCase()"
          />
          <v-autocomplete
            v-if="admin"
            v-model="owner"
            label="Owner"
            :items="owners"
            :custom-filter="ownerFilter"
            :item-props="ownerProps"
            :loading="loadingOwners"
            :rules="[ownerRule]"
            no-data-text="No user found"
          />
          <v-textarea
            v-model="description"
            label="Description"
            rows="3"
            auto-grow
          />
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn
          text="Cancel"
          @click="open = false"
        />
        <v-btn
          color="primary"
          text="Create"
          :disabled="!canCreate"
          :loading="saving"
          @click="create"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
