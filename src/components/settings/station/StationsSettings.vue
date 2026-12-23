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
import {hasOwnStation, opensCreatedStation, type Station, stationErrorText} from '@/components/settings/station/Station'
import PendingInvitations from '@/components/settings/station/PendingInvitations.vue'
import StationCreateDialog from '@/components/settings/station/StationCreateDialog.vue'

const authentStore = useAuthentStore()
const router = useRouter()
const stationsStore = useStationsStore()

const stationList = ref<Station[]>([])
const loading = ref(false)
const errorMessage = ref('')
const createDialog = ref(false)
/** The dialog creates the station of any owner for an administrator, the station of the user otherwise. */
const adminDialog = ref(false)

// Both buttons wait for the list: before it, the user's stations are not known.
const loaded = computed(() => !loading.value && !errorMessage.value)
const canAddStation = computed(() => loaded.value && authentStore.hasPermission('administrate'))
const canCreateOwnStation = computed(() => loaded.value && !hasOwnStation(stationList.value))

function openCreateDialog(admin: boolean) {
  adminDialog.value = admin
  createDialog.value = true
}

const createdMessage = ref('')

async function onCreated(station: Station, owner: string) {
  if (opensCreatedStation(owner, authentStore.account?.name ?? '')) {
    await router.push(`/settings/station/${station.id}`)
    return
  }
  // Created for someone else: the administrator has no access to its page
  createdMessage.value = `Station ${station.mainQRZ} created for ${owner}`
  await loadStations()
}

async function loadStations() {
  if (!authentStore.isAuthenticated()) return

  loading.value = true
  errorMessage.value = ''
  try {
    stationList.value = await stationsStore.getStations()
  } catch (error) {
    errorMessage.value = stationErrorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(loadStations)
</script>

<template>
  <v-card-title>Stations</v-card-title>
  <v-card-text>
    <template v-if="!authentStore.isAuthenticated()">
      <p class="text-body-2">
        Log in to see your stations.
      </p>
    </template>
    <template v-else>
      <v-alert
        v-if="errorMessage"
        class="mb-2"
        type="error"
        variant="tonal"
        :text="errorMessage"
      />
      <v-alert
        v-if="createdMessage"
        class="mb-2"
        type="success"
        variant="tonal"
        closable
        :text="createdMessage"
        @click:close="createdMessage = ''"
      />
      <PendingInvitations @accepted="loadStations" />
      <v-list lines="two">
        <v-list-item
          v-for="station in stationList"
          :key="station.id"
          :subtitle="station.description"
          :to="`/settings/station/${station.id}`"
          prepend-icon="mdi-radio-tower"
        >
          <template #title>
            <span class="text-primary">{{ station.mainQRZ }}</span>
          </template>
        </v-list-item>
        <v-list-item
          v-if="!loading && !errorMessage && stationList.length === 0"
          title="No station available"
        />
      </v-list>

      <v-btn
        v-if="canAddStation"
        class="mt-2 mr-2"
        color="primary"
        prepend-icon="mdi-plus"
        @click="openCreateDialog(true)"
      >
        New station
      </v-btn>
      <v-btn
        v-if="canCreateOwnStation"
        class="mt-2 mr-2"
        :color="canAddStation ? undefined : 'primary'"
        prepend-icon="mdi-radio-tower"
        @click="openCreateDialog(false)"
      >
        Create my station
      </v-btn>
      <v-btn
        class="mt-2"
        variant="text"
        prepend-icon="mdi-refresh"
        :loading="loading"
        @click="loadStations"
      >
        Refresh
      </v-btn>
      <StationCreateDialog
        v-model="createDialog"
        :admin="adminDialog"
        @created="onCreated"
      />
    </template>
  </v-card-text>
</template>
