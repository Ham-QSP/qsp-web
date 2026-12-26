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

<!-- A transmit setting: its switch when the rig has one, its level, and for the antenna tuner the start of a tuning. -->
<template>
  <v-card
    min-width="240"
    class="pb-2"
  >
    <v-card-subtitle class="pt-3">
      {{ transmitControlName(control) }}
    </v-card-subtitle>
    <v-card-text class="pb-0">
      <v-switch
        v-if="switchable"
        :model-value="active"
        label="On"
        color="warning"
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
          color="warning"
          density="compact"
          hide-details
          @update:model-value="(next) => emit('level', next, false)"
          @end="(next) => emit('level', next, true)"
        />
        <span class="level-value text-body-2">{{ levelText }}</span>
      </div>
      <v-btn
        v-if="tunable"
        class="text-none my-2"
        color="warning"
        variant="tonal"
        block
        :disabled="onTheAir"
        @click="emit('tune')"
      >
        Tune now
      </v-btn>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import {formatLevel, type LevelCapability} from '@/rig/receiverControls'
import {formatGain, type TransmitControl, transmitControlName} from '@/rig/transmitControls'

const props = defineProps<{
  control: TransmitControl
  /** The setting can be switched on or off. */
  switchable: boolean
  active: boolean
  /** The range of the level, when it can be set: in dB for the microphone gain. */
  level: Pick<LevelCapability, 'min' | 'max' | 'step'> | undefined
  value: number | undefined
  /** A tuning can be started from this menu. */
  tunable: boolean
  /** Somebody is on the air: no tuning can start. */
  onTheAir: boolean
}>()

const emit = defineEmits<{
  switch: [enabled: boolean]
  /** final: the slider was released. */
  level: [value: number, final: boolean]
  tune: []
}>()

const levelText = computed(() => {
  if (!props.level) return ''
  const value = props.value ?? props.level.min
  if (props.control === 'mic') return formatGain(value)
  if (props.level.max <= props.level.min) return formatLevel(0)
  return formatLevel((value - props.level.min) / (props.level.max - props.level.min))
})
</script>

<style scoped lang="sass">
.level-value
  min-width: 4em
  text-align: right
  white-space: nowrap
</style>
