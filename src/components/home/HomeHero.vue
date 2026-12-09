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
  <v-container
    max-width="1100"
    class="pt-10"
  >
    <h1 class="text-h3 font-weight-bold mb-4">
      Operate your radio from anywhere.
    </h1>
    <p class="text-h6 font-weight-regular text-medium-emphasis mb-6 hero-lead">
      QSP puts your own transceiver in a browser tab: tune, change mode and band, and hear the band live — from the
      sofa, the office or the other side of the world.
    </p>
    <div class="d-flex flex-wrap ga-3 mb-10">
      <v-btn
        color="primary"
        size="large"
        href="#get-started"
      >
        Get started
      </v-btn>
      <v-btn
        size="large"
        variant="outlined"
        :href="docsHome"
      >
        Read the docs
      </v-btn>
    </div>

    <picture class="hero-picture">
      <source
        v-for="source in image.sources"
        :key="source.url"
        :srcset="source.url"
        :type="source.type"
      >
      <img
        :src="image.fallback.url"
        alt="Screenshot of the QSP rig page"
        class="hero-image"
      >
    </picture>
  </v-container>
</template>

<script lang="ts" setup>
import {useAuthentStore} from '@/stores/authent'
import {docUrl} from '@/home/docs'
import {homeImageSources} from '@/home/images'

// The documentation and the picture come from the configuration of the deployment (config.json)
const config = useAuthentStore().config
const docsHome = docUrl(config.docUrl)
const image = homeImageSources(config.homeImages)
</script>

<style scoped lang="sass">
.hero-lead
  max-width: 46rem

// A fixed ratio, so a final picture of another proportion does not shift the page when it loads
.hero-picture
  display: block

.hero-image
  display: block
  width: 100%
  aspect-ratio: 12 / 7
  object-fit: cover
  border-radius: 14px
  border: 1px solid rgba(var(--v-theme-on-background), 0.16)
</style>
