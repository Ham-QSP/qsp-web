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

<!-- The band-pass curve of a receive filter, in the color of the text around it. -->
<template>
  <svg
    class="filter-icon"
    :width="ICON_WIDTH"
    :height="ICON_HEIGHT + 2"
    :viewBox="`0 -1 ${ICON_WIDTH} ${ICON_HEIGHT + 2}`"
    aria-hidden="true"
  >
    <path
      :d="path"
      fill="currentColor"
      fill-opacity="0.25"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
  </svg>
</template>

<script setup lang="ts">
import {bandPassPath, ICON_HEIGHT, ICON_WIDTH} from '@/rig/filterBadge'

const props = defineProps<{
  /** From filterShapeRatio: 0 the narrowest, 1 the widest. */
  ratio: number
}>()

const path = computed(() => bandPassPath(props.ratio))
</script>

<style scoped lang="sass">
.filter-icon
  flex: none
  overflow: visible
</style>
