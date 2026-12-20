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

<!-- The settings of noise reduction, noise blanker, RF gain or squelch: switched on or off when the rig has a switch, and their level. -->
<template>
  <v-card
    min-width="240"
    class="pb-2"
  >
    <v-card-subtitle class="pt-3">
      {{ controlName(control) }}
    </v-card-subtitle>
    <v-card-text class="pb-0">
      <v-switch
        v-if="switchable"
        :model-value="active"
        label="On"
        color="primary"
        density="compact"
        hide-details
        @update:model-value="(value) => emit('switch', value === true)"
      />
      <div
        v-if="level"
        class="d-flex align-center ga-3"
      >
        <v-slider
          :model-value="value ?? level.min"
          :min="level.min"
          :max="level.max"
          :step="level.step > 0 ? level.step : (level.max - level.min) / 100"
          color="primary"
          density="compact"
          hide-details
          @update:model-value="(next) => emit('level', next, false)"
          @end="(next) => emit('level', next, true)"
        />
        <span class="level-value text-body-2">{{ formatLevel(ratio) }}</span>
      </div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import {controlName, formatLevel, type LevelCapability, type ReceiverControl} from '@/rig/receiverControls'

const props = defineProps<{
  control: ReceiverControl
  /** The control can be switched on or off. */
  switchable: boolean
  active: boolean
  /** The range of the level, when it can be set. */
  level: LevelCapability | undefined
  value: number | undefined
}>()

const emit = defineEmits<{
  switch: [enabled: boolean]
  /** final: the slider was released. */
  level: [value: number, final: boolean]
}>()

const ratio = computed(() => {
  if (!props.level || props.level.max <= props.level.min) return 0
  return ((props.value ?? props.level.min) - props.level.min) / (props.level.max - props.level.min)
})
</script>

<style scoped lang="sass">
.level-value
  min-width: 3.5em
  text-align: right
</style>
