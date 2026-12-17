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
import {storeToRefs} from 'pinia'
import {useAgentControlStore} from '@/stores/agentControl'
import tokens from '@ham-qsp/qsp-style/tokens.json'
import {Direction, Edge, FlexDirection, loadYoga, Wrap, type Config, type Node, type Yoga} from 'yoga-layout/load'
import {absoluteRect, hitTest, type HitBox, type Rect} from '@/rig/displayHitTest'
import {
  advanceFrequency,
  createSendThrottle,
  type DragProgress,
  dragSpeed,
  formatStep,
  frequencyLimits,
  MAX_DRAG_DISTANCE,
} from '@/rig/frequencyDrag'

const props = withDefaults(defineProps<{
  backgroundColor?: string
  primaryTextColor?: string
  secondaryTextColor?: string
  highlightColor?: string
  highlightTextColor?: string
  alertColor?: string
  warningColor?: string
}>(), {
  backgroundColor: tokens.color.background,
  primaryTextColor: tokens.color.text,
  secondaryTextColor: tokens.color.textSecondary,
  highlightColor: tokens.color.primary,
  highlightTextColor: tokens.color.onPrimary,
  alertColor: tokens.color.error,
  warningColor: tokens.color.warning,
})

const canvas = ref<HTMLCanvasElement | null>(null)
const agentControlStore = useAgentControlStore()
const {vfoState, transceiverCapabilities} = storeToRefs(agentControlStore)
/** The frequency of a drag under way: shown in place of the one of the agent, which comes back late. */
const dragFrequency = ref<number | null>(null)
const frequency = computed(() => {
  const value = dragFrequency.value ?? vfoState.value?.frequency ?? 0
  if (vfoState.value === null || value === 0) return ''

  return value.toLocaleString('de-DE')
})
const mode = computed(() => vfoState.value?.mode ?? '')
const displayFont = tokens.font.mono
const layoutParameter: LayoutParameter = {
  rootMargin: 20,
  rootPadding: 20,
  frequencyMinHeight: 50,
  frequencyMinWidth: 200,
  frequencyHeight: 50,
  frequencyFlexGrow: 1,
  frequencyAspectRatio: 2,
  modeContainerWidth: 100,
  modeContainerMinHeight: 50,
  modeContainerPadding: 10,
  modeWidth: 80,
  modeHeight: 26,
}

let resizeObserver: ResizeObserver | null = null
let yoga: Yoga | null = null

/** The clickable parts of the display. */
type DisplayPart = 'mode' | 'frequency'
/** The clickable parts, as last drawn. */
let hitBoxes: HitBox<DisplayPart>[] = []

interface LayoutParameter {
  rootMargin: number
  rootPadding: number
  frequencyMinHeight: number
  frequencyMinWidth: number
  frequencyHeight: number
  frequencyFlexGrow: number
  frequencyAspectRatio: number
  modeContainerWidth: number
  modeContainerMinHeight: number
  modeContainerPadding: number
  modeWidth: number
  modeHeight: number
}

interface DisplayLayout {
  config: Config
  rootNode: Node
  frequencyNode: Node
  modeContainerNode: Node
  modeNode: Node
}

function drawDisplay() {
  const element = canvas.value
  if (!element) return

  const context = element.getContext('2d')
  if (!context) return

  const bounds = element.getBoundingClientRect()
  const cssWidth = Math.max(1, bounds.width)
  const cssHeight = Math.max(1, bounds.height)
  const pixelRatio = window.devicePixelRatio || 1
  const canvasWidth = Math.round(cssWidth * pixelRatio)
  const canvasHeight = Math.round(cssHeight * pixelRatio)

  if (element.width !== canvasWidth || element.height !== canvasHeight) {
    element.width = canvasWidth
    element.height = canvasHeight
  }

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, cssWidth, cssHeight)

  context.fillStyle = props.backgroundColor
  context.fillRect(0, 0, cssWidth, cssHeight)

  hitBoxes = []
  if (!yoga) return

  const displayLayout = buildDisplayLayout(yoga, cssWidth, cssHeight, layoutParameter)

  try {
    const rootRect = absoluteRect(displayLayout.rootNode)

    context.save()
    context.strokeStyle = props.secondaryTextColor
    context.globalAlpha = 0.38
    context.lineWidth = 2
    context.strokeRect(rootRect.left, rootRect.top, rootRect.width, rootRect.height)
    context.restore()

    if (vfoState.value != null) {
      const frequencyRect = absoluteRect(displayLayout.frequencyNode)
      drawDisplayFrequency(context, frequencyRect)
      const modeRect = absoluteRect(displayLayout.modeNode)
      drawMode(context, modeRect)
      hitBoxes = [{id: 'frequency', ...frequencyRect}, {id: 'mode', ...modeRect}]
    }
  } finally {
    displayLayout.rootNode.freeRecursive()
    displayLayout.config.free()
  }
}

function buildDisplayLayout(
  yogaEngine: Yoga,
  canvasWidth: number,
  canvasHeight: number,
  parameter: LayoutParameter,
): DisplayLayout {
  const config = yogaEngine.Config.create()
  config.setUseWebDefaults(false)

  const rootNode = yogaEngine.Node.create(config)
  rootNode.setWidth(canvasWidth - parameter.rootMargin * 2)
  rootNode.setHeight(canvasHeight - parameter.rootMargin * 2)
  rootNode.setMargin(Edge.All, parameter.rootMargin)
  rootNode.setPadding(Edge.All, parameter.rootPadding)
  rootNode.setFlexWrap(Wrap.Wrap)
  rootNode.setFlexDirection(FlexDirection.Row)

  const frequencyNode = yogaEngine.Node.create(config)
  frequencyNode.setMinHeight(parameter.frequencyMinHeight)
  frequencyNode.setMinWidth(parameter.frequencyMinWidth)
  frequencyNode.setHeight(parameter.frequencyHeight)
  frequencyNode.setFlexGrow(parameter.frequencyFlexGrow)
  frequencyNode.setAspectRatio(parameter.frequencyAspectRatio)
  rootNode.insertChild(frequencyNode, 0)

  const modeContainerNode = yogaEngine.Node.create(config)
  modeContainerNode.setWidth(parameter.modeContainerWidth)
  modeContainerNode.setMinHeight(parameter.modeContainerMinHeight)
  modeContainerNode.setPadding(Edge.All, parameter.modeContainerPadding)
  rootNode.insertChild(modeContainerNode, 1)

  const modeNode = yogaEngine.Node.create(config)
  modeNode.setWidth(parameter.modeWidth)
  modeNode.setHeight(parameter.modeHeight)
  modeContainerNode.insertChild(modeNode, 0)

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {config, rootNode, frequencyNode, modeContainerNode, modeNode}
}

function estimateFontHeightForWidth(
  context: CanvasRenderingContext2D,
  width: number,
  text: string,
  fontFamily: string,
): number {
  if (width <= 0 || text.length === 0) return 1

  const baseFontHeight = 100
  context.save()
  context.font = `${baseFontHeight}px ${fontFamily}`
  const measuredWidth = context.measureText(text).width
  context.restore()

  if (measuredWidth <= 0) return 1

  return Math.max(1, Math.floor(baseFontHeight * width / measuredWidth))
}

function drawDisplayFrequency(context: CanvasRenderingContext2D, layout: Rect) {
  const fontHeight = estimateFontHeightForWidth(context, layout.width, frequency.value, displayFont)

  context.font = `${fontHeight}px ${displayFont}`
  context.textAlign = 'left'
  context.textBaseline = 'top'
  context.fillStyle = props.primaryTextColor
  context.fillText(frequency.value, layout.left, layout.top)
}
function drawMode(context: CanvasRenderingContext2D, modeLayout: Rect) {
  const modeLeft = modeLayout.left
  const modeTop = modeLayout.top

  context.fillStyle = props.highlightColor
  context.beginPath()
  context.roundRect(modeLeft, modeTop, modeLayout.width, modeLayout.height, 5)
  context.fill()
  context.font = `bold 16px ${displayFont}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = props.highlightTextColor
  context.fillText(mode.value, modeLeft + modeLayout.width / 2, modeTop + modeLayout.height / 2)
}

/** The part of the display under the pointer; offsetX and offsetY are CSS pixels, as the layout. */
function partAt(event: PointerEvent | MouseEvent): DisplayPart | null {
  return hitTest(hitBoxes, event.offsetX, event.offsetY)
}

const hovered = ref<DisplayPart | null>(null)
/** The part where the pointer went down, for the click on the mode. */
let pressedPart: DisplayPart | null = null

/** At most one frequency per interval goes to the agent during a drag, so as not to flood the data channel. */
const SEND_INTERVAL = 50

/** A drag on the frequency: the point of the press, in the viewport, and where the pointer is now. */
interface FrequencyDrag {
  pointerId: number
  originX: number
  originY: number
  pointerY: number
  progress: DragProgress
  lastTime: number
  frame: number
  throttle: ReturnType<typeof createSendThrottle<number>>
}

let drag: FrequencyDrag | null = null
/** What the slider shows; null when no drag is under way. */
const slider = ref<{x: number, y: number, offset: number} | null>(null)
const sliderSpeed = computed(() => slider.value ? dragSpeed(slider.value.offset, mode.value) : null)

function onPointerDown(event: PointerEvent) {
  const part = partAt(event)
  pressedPart = part
  if (part !== 'frequency' || drag !== null || vfoState.value === null) return
  if (event.pointerType === 'mouse' && event.button !== 0) return

  event.preventDefault()
  canvas.value?.setPointerCapture(event.pointerId)
  drag = {
    pointerId: event.pointerId,
    originX: event.clientX,
    originY: event.clientY,
    pointerY: event.clientY,
    progress: {frequency: vfoState.value.frequency, carry: 0},
    lastTime: performance.now(),
    frame: requestAnimationFrame(dragFrame),
    throttle: createSendThrottle<number>(SEND_INTERVAL),
  }
  dragFrequency.value = drag.progress.frequency
  slider.value = {x: event.clientX, y: event.clientY, offset: 0}
}

function onPointerMove(event: PointerEvent) {
  if (drag !== null) {
    if (event.pointerId !== drag.pointerId) return
    drag.pointerY = event.clientY
    slider.value = {x: drag.originX, y: drag.originY, offset: drag.originY - event.clientY}
    return
  }
  hovered.value = partAt(event)
}

function onPointerUp(event: PointerEvent) {
  if (drag !== null) {
    if (event.pointerId === drag.pointerId) endDrag()
    return
  }
  if (pressedPart === 'mode' && partAt(event) === 'mode') agentControlStore.selectNextMode()
  pressedPart = null
}

function onPointerCancel(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
  pressedPart = null
}

/** Moves the frequency for the time elapsed since the last frame, whatever the refresh rate of the screen. */
function dragFrame(now: number) {
  if (drag === null) return
  const elapsed = Math.min(0.1, Math.max(0, (now - drag.lastTime) / 1000))
  drag.lastTime = now

  const speed = dragSpeed(drag.originY - drag.pointerY, mode.value)
  const ranges = transceiverCapabilities.value?.rxFrequencyRanges ?? []
  const limits = frequencyLimits(drag.progress.frequency, ranges)
  const progress = advanceFrequency(drag.progress, speed, elapsed, limits)
  if (progress.frequency !== drag.progress.frequency) {
    dragFrequency.value = progress.frequency
    const toSend = drag.throttle.offer(progress.frequency, now)
    if (toSend !== null) agentControlStore.setFrequency(toSend)
  }
  drag.progress = progress
  drag.frame = requestAnimationFrame(dragFrame)
}

/** Stops the drag: the last frequency goes to the agent, and the display follows the agent again. */
function endDrag() {
  if (drag === null) return
  cancelAnimationFrame(drag.frame)
  const last = drag.throttle.flush()
  if (last !== null) agentControlStore.setFrequency(last)
  // Shown until the agent tells its own frequency, so that the display does not jump back
  if (vfoState.value !== null) vfoState.value.frequency = drag.progress.frequency
  if (canvas.value?.hasPointerCapture(drag.pointerId)) canvas.value.releasePointerCapture(drag.pointerId)
  drag = null
  dragFrequency.value = null
  slider.value = null
  pressedPart = null
}

/** The cursor of the canvas: a vertical drag on the frequency, a click on the mode. */
const cursor = computed(() => {
  if (slider.value !== null || hovered.value === 'frequency') return 'ns-resize'
  if (hovered.value === 'mode') return 'pointer'
  return 'default'
})

/** The slider in pixels: the track spans the maximal distance on each side of the point of the press. */
const sliderStyle = computed(() => slider.value && {
  left: `${slider.value.x}px`,
  top: `${slider.value.y}px`,
  // Out of the application, the slider takes its colors from the display rather than from the theme
  '--slider-color': props.highlightColor,
  '--slider-text-color': props.highlightTextColor,
  '--slider-track-color': props.secondaryTextColor,
})
const thumbOffset = computed(() => {
  if (!slider.value) return 0
  return Math.max(-MAX_DRAG_DISTANCE, Math.min(MAX_DRAG_DISTANCE, slider.value.offset))
})

onMounted(async () => {
  yoga = await loadYoga()

  resizeObserver = new ResizeObserver(() => drawDisplay())

  if (canvas.value) {
    resizeObserver.observe(canvas.value)
  }

  await document.fonts?.load(`100px ${displayFont}`)
  drawDisplay()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  endDrag()
})

watch(props, () => drawDisplay())
watch(frequency, () => drawDisplay())
watch(mode, () => drawDisplay())
</script>

<template>
  <canvas
    ref="canvas"
    class="transceiver-control"
    :style="{cursor}"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerCancel"
    @pointerleave="hovered = null"
    @contextmenu.prevent
  />
  <!-- In the body, so that the slider is not cut by the canvas: it is taller than the display -->
  <Teleport to="body">
    <div
      v-if="slider && sliderSpeed"
      class="frequency-slider"
      :style="sliderStyle"
      aria-hidden="true"
    >
      <div class="track" />
      <div
        class="fill"
        :class="{down: thumbOffset < 0}"
        :style="{height: `${Math.abs(thumbOffset)}px`, opacity: 0.35 + 0.65 * sliderSpeed.intensity}"
      />
      <div class="center" />
      <div
        class="thumb"
        :style="{transform: `translate(-50%, calc(-50% - ${thumbOffset}px))`}"
      />
      <div
        v-if="sliderSpeed.step > 0"
        class="step-label"
        :style="{transform: `translateY(calc(-50% - ${thumbOffset}px))`}"
      >
        {{ sliderSpeed.direction > 0 ? '▲' : '▼' }} {{ formatStep(sliderSpeed.step) }}
      </div>
    </div>
  </Teleport>
  <v-container class="">
    <v-responsive
      class="align-centerfill-height mx-auto"
      max-width="900"
    >

      <div class="text-center">
        <div class="text-body-2 font-weight-light mb-n1">
        </div>
      </div>
    </v-responsive>
  </v-container>
</template>

<style scoped lang="sass">
.transceiver-control
  width: 100%
  height: 300px
  overflow: hidden

canvas
  display: block
  width: 100%
  height: 100%
  // The drag on the frequency must not scroll or zoom the page, nor select or open a menu on a long press
  touch-action: none
  user-select: none
  -webkit-user-select: none
  -webkit-touch-callout: none

// Centered on the point of the press; the track spans the maximal distance up and down
$track-length: 420px

.frequency-slider
  position: fixed
  width: 0
  height: 0
  z-index: 3000
  pointer-events: none

  .track, .fill, .center, .thumb, .step-label
    position: absolute

  .track
    left: -4px
    top: calc(#{$track-length} / -2)
    width: 8px
    height: $track-length
    border-radius: 4px
    background: var(--slider-track-color)
    opacity: 0.4

  .fill
    left: -4px
    bottom: 0
    width: 8px
    border-radius: 4px
    background: var(--slider-color)

    &.down
      bottom: auto
      top: 0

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

  .step-label
    left: 34px
    top: 0
    white-space: nowrap
    padding: 2px 8px
    border-radius: 4px
    font-weight: bold
    color: var(--slider-text-color)
    background: var(--slider-color)
</style>
