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
  <v-sheet
    class="mt-10 py-10"
    color="surface-variant"
  >
    <v-container
      max-width="1100"
      class="d-flex flex-wrap align-center ga-6"
    >
      <div class="band-text">
        <h2 class="text-h5 font-weight-bold mb-2">
          Free and open source
        </h2>
        <p>
          Every part of QSP is free software, developed in the open by radio amateurs. Want your own instance? A single
          <code>docker compose</code> file runs all the services on one machine.
        </p>
      </div>
      <div class="d-flex flex-wrap ga-3">
        <v-btn
          variant="outlined"
          :href="selfHosting"
        >
          Self-host QSP
        </v-btn>
        <v-btn
          variant="outlined"
          href="https://github.com/Ham-QSP/Qsp"
          rel="noopener noreferrer"
          target="_blank"
        >
          Source on GitHub
        </v-btn>
      </div>
    </v-container>
  </v-sheet>
</template>

<script lang="ts" setup>
import {useAuthentStore} from '@/stores/authent'
import {docUrl} from '@/home/docs'

const selfHosting = docUrl(useAuthentStore().config.docUrl, 'advanced/self-hosting.html')
</script>

<style scoped lang="sass">
.band-text
  flex: 1 1 380px
</style>
