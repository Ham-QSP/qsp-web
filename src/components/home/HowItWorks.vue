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
import {howItWorksParts as parts} from '@/home/content'
</script>
