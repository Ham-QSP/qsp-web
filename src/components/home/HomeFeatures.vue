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
  <v-container max-width="1100">
    <h2 class="text-h4 font-weight-bold mb-6">
      What QSP gives you
    </h2>
    <v-row>
      <v-col
        cols="12"
        md="4"
      >
        <v-card
          class="h-100"
          variant="outlined"
        >
          <v-card-item>
            <template #prepend>
              <v-icon
                icon="mdi-web"
                color="primary"
              />
            </template>
            <v-card-title>Just a browser</v-card-title>
          </v-card-item>
          <v-card-text>Nothing to install on the computer you operate from. Open a page, sign in to a QSP service, and your rig is there.</v-card-text>
        </v-card>
      </v-col>
      <v-col
        cols="12"
        md="4"
      >
        <v-card
          class="h-100"
          variant="outlined"
        >
          <v-card-item>
            <template #prepend>
              <v-icon
                icon="mdi-headphones"
                color="primary"
              />
            </template>
            <v-card-title>Live audio</v-card-title>
          </v-card-item>
          <v-card-text>Hear the receiver in real time, with low-latency Opus audio streamed straight from your shack.</v-card-text>
        </v-card>
      </v-col>
      <v-col
        cols="12"
        md="4"
      >
        <v-card
          class="h-100"
          variant="outlined"
        >
          <v-card-item>
            <template #prepend>
              <v-icon
                icon="mdi-radio-tower"
                color="primary"
              />
            </template>
            <v-card-title>Your rig, via Hamlib</v-card-title>
          </v-card-item>
          <v-card-text>Frequency, mode, band and VFO control for the many transceivers Hamlib supports, over your usual CAT cable.</v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>
