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

<!--
  The slider of a drag on the frequency, centered on the point of the press. Vertically a lever (the farther, the
  faster), horizontally a bar (the position sets the offset). In the body, so that the canvas does not cut it.
-->
<template>
  <Teleport to="body">
    <div
      class="frequency-slider"
      :style="rootStyle"
      aria-hidden="true"
    >
      <template v-if="showVertical">
        <div
          class="v-track"
          :class="{pale: axis === null}"
        />
        <div
          v-if="verticalActive"
          class="v-fill"
          :class="{down: thumbY > 0}"
          :style="{height: `${Math.abs(thumbY)}px`, opacity: 0.35 + 0.65 * (speed?.intensity ?? 0)}"
        />
      </template>
      <template v-if="showHorizontal">
        <div
          class="h-track"
          :class="{pale: axis === null}"
          :style="{left: `${-reach.left}px`, width: `${reach.left + reach.right}px`}"
        />
        <div
          v-if="horizontalActive"
          class="h-fill"
          :class="{left: thumbX < 0}"
          :style="{width: `${Math.abs(thumbX)}px`}"
        />
        <template v-if="horizontalActive">
          <div
            class="tick"
            :style="{transform: `translateX(${-reach.left}px)`}"
          >
            {{ formatOffset(ends.left) }}
          </div>
          <div class="tick">
            0
          </div>
          <div
            class="tick"
            :style="{transform: `translateX(calc(-100% + ${reach.right}px))`}"
          >
            {{ formatOffset(ends.right) }}
          </div>
        </template>
      </template>
      <div class="center" />
      <div
        class="thumb"
        :style="{transform: `translate(calc(-50% + ${thumbX}px), calc(-50% + ${thumbY}px))`}"
      />
      <div
        v-if="verticalActive && speed && speed.step > 0"
        class="label step-label"
        :style="{transform: `translate(${thumbX}px, calc(-50% + ${thumbY}px))`}"
      >
        {{ speed.direction > 0 ? '▲' : '▼' }} {{ formatStep(speed.step) }}
      </div>
      <div
        v-if="horizontalActive"
        class="label offset-label"
        :style="{transform: `translate(calc(-50% + ${labelX}px), ${thumbY}px)`}"
      >
        {{ formatOffset(offset) }}
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import {
  type BarReach,
  type DragAxis,
  type DragSpeed,
  formatOffset,
  formatStep,
  horizontalOffset,
  MAX_DRAG_DISTANCE,
} from '@/rig/frequencyDrag'

const props = defineProps<{
  /** The point of the press, in the viewport. */
  x: number
  y: number
  axis: DragAxis
  /** Where the pointer is from the point of the press: dx to the right, dy upwards. */
  dx: number
  dy: number
  reach: BarReach
  /** The speed of the vertical lever. */
  speed: DragSpeed | null
  /** The offset of the horizontal bar, in Hz, and the mode that sets its values at the ends. */
  offset: number
  mode: string
  color: string
  textColor: string
  trackColor: string
}>()

const verticalActive = computed(() => props.axis === 'vertical' || props.axis === 'both')
const horizontalActive = computed(() => props.axis === 'horizontal' || props.axis === 'both')
// Before the axis is picked, both show pale, to tell the two ways
const showVertical = computed(() => verticalActive.value || props.axis === null)
const showHorizontal = computed(() => horizontalActive.value || props.axis === null)

/** The thumb, in CSS pixels from the point of the press (y downwards): on the active axes, within the tracks. */
const thumbX = computed(() => {
  if (props.axis === null) return props.dx
  if (!horizontalActive.value) return 0
  return Math.max(-props.reach.left, Math.min(props.reach.right, props.dx))
})
const thumbY = computed(() => {
  if (props.axis === null) return -props.dy
  if (!verticalActive.value) return 0
  return -Math.max(-MAX_DRAG_DISTANCE, Math.min(MAX_DRAG_DISTANCE, props.dy))
})

/** The offsets at the two ends of the bar, in Hz. */
const ends = computed(() => ({
  left: horizontalOffset(-props.reach.left, props.reach, props.mode),
  right: horizontalOffset(props.reach.right, props.reach, props.mode),
}))
/** The label of the offset follows the thumb, but stays whole when the thumb is on an edge of the display. */
const LABEL_HALF_WIDTH = 44
const labelX = computed(() => Math.max(
  Math.min(0, LABEL_HALF_WIDTH - props.reach.left),
  Math.min(Math.max(0, props.reach.right - LABEL_HALF_WIDTH), thumbX.value),
))

const rootStyle = computed(() => ({
  left: `${props.x}px`,
  top: `${props.y}px`,
  '--slider-color': props.color,
  '--slider-text-color': props.textColor,
  '--slider-track-color': props.trackColor,
  '--slider-track-length': `${MAX_DRAG_DISTANCE * 2}px`,
}))
</script>

<style scoped lang="sass">
.frequency-slider
  position: fixed
  width: 0
  height: 0
  z-index: 3000
  pointer-events: none

  > *
    position: absolute

.v-track, .h-track
  border-radius: 4px
  background: var(--slider-track-color)
  opacity: 0.4

  &.pale
    opacity: 0.15

.v-track
  left: -4px
  top: calc(var(--slider-track-length) / -2)
  width: 8px
  height: var(--slider-track-length)

.h-track
  top: -4px
  height: 8px

.v-fill
  left: -4px
  bottom: 0
  width: 8px
  border-radius: 4px
  background: var(--slider-color)

  &.down
    bottom: auto
    top: 0

.h-fill
  top: -4px
  left: 0
  height: 8px
  border-radius: 4px
  background: var(--slider-color)

  &.left
    left: auto
    right: 0

.center
  left: -12px
  top: -1px
  width: 24px
  height: 2px
  background: var(--slider-track-color)

.thumb
  left: 0
  top: 0
  width: 44px
  height: 44px
  border-radius: 50%
  border: 3px solid var(--slider-color)
  background: color-mix(in srgb, var(--slider-color) 20%, transparent)

.label
  top: 0
  white-space: nowrap
  padding: 2px 8px
  border-radius: 4px
  font-weight: bold
  color: var(--slider-text-color)
  background: var(--slider-color)

.step-label
  left: 34px

// Above the finger, which hides what is under it
.offset-label
  left: 0
  top: -62px

.tick
  left: 0
  top: 12px
  transform: translateX(-50%)
  white-space: nowrap
  font-size: 0.75rem
  color: var(--slider-track-color)
</style>
