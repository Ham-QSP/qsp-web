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
      How it works
    </h2>
    <HowItWorksDiagram />
    <v-row>
      <v-col
        v-for="part in parts"
        :key="part.title"
        cols="12"
        md="4"
      >
        <h3 class="text-h6 mb-2">
          {{ part.title }}
        </h3>
        <p class="text-medium-emphasis">
          {{ part.text }}
        </p>
      </v-col>
    </v-row>
  </v-container>
</template>

<script lang="ts" setup>
const parts = [
  {
    title: 'The agent',
    text: 'A small program that runs on a Linux computer next to your rig — a Raspberry Pi is ideal. It drives the '
      + 'transceiver through Hamlib over CAT and captures its audio from your sound interface.',
  },
  {
    title: 'The QSP services',
    text: 'They check who you are and tell your browser and your agent how to reach each other. That is all: once the '
      + 'connection is up, they step aside.',
  },
  {
    title: 'Your browser',
    text: 'Connects straight to your agent, peer to peer, with WebRTC. Audio flows from the rig to you, control flows '
      + 'from you to the rig, over that one direct link.',
  },
]
</script>
