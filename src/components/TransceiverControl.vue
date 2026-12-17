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
import {useAgentControlStore, type VfoMode} from '@/stores/agentControl'
import tokens from '@ham-qsp/qsp-style/tokens.json'
import {Direction, Edge, FlexDirection, loadYoga, Wrap, type Config, type Node, type Yoga} from 'yoga-layout/load'
import {absoluteRect, hitTest, type HitBox, type Rect} from '@/rig/displayHitTest'
import {
  barReach,
  type BarReach,
  createSendThrottle,
  dragAxis,
  type DragAxis,
  type DragAxisMode,
  dragFrame,
  dragSpeed,
  type DragState,
  type FrequencyLimits,
  frequencyLimits,
  horizontalSpanForMode,
} from '@/rig/frequencyDrag'
import FrequencySlider from '@/components/rig/FrequencySlider.vue'
import FilterIcon from '@/components/rig/FilterIcon.vue'
import {filterWidths, formatFilterWidth, normalFilterWidth} from '@/rig/filterWidth'
import {drawFilterBadge, filterShapeRatio} from '@/rig/filterBadge'

const props = withDefaults(defineProps<{
  backgroundColor?: string
  primaryTextColor?: string
  secondaryTextColor?: string
  highlightColor?: string
  highlightTextColor?: string
  alertColor?: string
  warningColor?: string
  /** The axes of a drag on the frequency: one locked by the first move, or both at once. */
  dragAxisMode?: DragAxisMode
}>(), {
  backgroundColor: tokens.color.background,
  primaryTextColor: tokens.color.text,
  secondaryTextColor: tokens.color.textSecondary,
  highlightColor: tokens.color.primary,
  highlightTextColor: tokens.color.onPrimary,
  alertColor: tokens.color.error,
  warningColor: tokens.color.warning,
  dragAxisMode: 'locked',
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
/** The widths of the receive filter in the current mode; empty when the mode has no choice, and then no badge. */
const widths = computed(() => filterWidths(transceiverCapabilities.value?.filters ?? [], mode.value))
const normalWidth = computed(() => normalFilterWidth(transceiverCapabilities.value?.filters ?? [], mode.value))
const filterWidth = computed(() => vfoState.value?.filterWidth ?? null)
const filterText = computed(() => filterWidth.value === null ? 'FIL' : formatFilterWidth(filterWidth.value))
const displayFont = tokens.font.mono
const layoutParameter: LayoutParameter = {
  rootMargin: 20,
  rootPadding: 20,
  frequencyMinHeight: 50,
  frequencyMinWidth: 200,
  frequencyHeight: 50,
  frequencyFlexGrow: 1,
  frequencyAspectRatio: 2,
  modeContainerWidth: 130,
  modeContainerMinHeight: 50,
  modeContainerPadding: 10,
  modeWidth: 110,
  modeHeight: 26,
  badgeGap: 8,
}

let resizeObserver: ResizeObserver | null = null
let yoga: Yoga | null = null

/** The clickable parts of the display. */
type DisplayPart = 'mode' | 'frequency' | 'filter'
/** The clickable parts, as last drawn. */
let hitBoxes: HitBox<DisplayPart>[] = []
/** The rectangle of the badge of the filter, as last drawn; null when it is not shown. */
/** The badges that open a menu, and their rectangles as last drawn: a badge not shown has none. */
type BadgePart = 'mode' | 'filter'
let badges: Partial<Record<BadgePart, Rect>> = {}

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
  badgeGap: number
}

interface DisplayLayout {
  config: Config
  rootNode: Node
  frequencyNode: Node
  modeContainerNode: Node
  modeNode: Node
  filterNode: Node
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
  badges = {}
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
      badges.mode = modeRect
      if (widths.value.length > 0) {
        const filterRect = absoluteRect(displayLayout.filterNode)
        drawFilter(context, filterRect)
        badges.filter = filterRect
        hitBoxes.push({id: 'filter', ...filterRect})
      }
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

  // Under the mode: the width of the receive filter
  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.modeWidth)
  filterNode.setHeight(parameter.modeHeight)
  filterNode.setMargin(Edge.Top, parameter.badgeGap)
  modeContainerNode.insertChild(filterNode, 1)

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {config, rootNode, frequencyNode, modeContainerNode, modeNode, filterNode}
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

function drawFilter(context: CanvasRenderingContext2D, layout: Rect) {
  drawFilterBadge(context, layout, {
    text: filterText.value,
    ratio: filterShapeRatio(filterWidth.value, widths.value),
    color: props.highlightColor,
    fontFamily: displayFont,
  })
}

/** The part of the display under the pointer; offsetX and offsetY are CSS pixels, as the layout. */
function partAt(event: PointerEvent | MouseEvent): DisplayPart | null {
  return hitTest(hitBoxes, event.offsetX, event.offsetY)
}

const hovered = ref<DisplayPart | null>(null)

/** At most one frequency per interval goes to the agent during a drag, so as not to flood the data channel. */
const SEND_INTERVAL = 50

/** A drag on the frequency: the point of the press, in the viewport, and where the pointer is now. */
interface FrequencyDrag {
  pointerId: number
  originX: number
  originY: number
  pointerX: number
  pointerY: number
  reach: BarReach
  limits: FrequencyLimits | null
  state: DragState
  /** The frequency shown, sent at the release. */
  frequency: number
  lastTime: number
  frame: number
  throttle: ReturnType<typeof createSendThrottle<number>>
}

let drag: FrequencyDrag | null = null
/** What the slider shows; null when no drag is under way. */
const slider = ref<{
  x: number
  y: number
  axis: DragAxis
  dx: number
  dy: number
  reach: BarReach
  offset: number
} | null>(null)
const sliderSpeed = computed(() => {
  if (!slider.value || slider.value.axis === 'horizontal') return null
  return dragSpeed(slider.value.dy, mode.value)
})
const sliderSpan = computed(() => horizontalSpanForMode(mode.value).span)

function onPointerDown(event: PointerEvent) {
  const part = partAt(event)
  if (part !== 'frequency' || drag !== null || vfoState.value === null) return
  if (event.pointerType === 'mouse' && event.button !== 0) return

  event.preventDefault()
  canvas.value?.setPointerCapture(event.pointerId)
  const start = vfoState.value.frequency
  const reach = barReach(event.clientX, window.innerWidth)
  drag = {
    pointerId: event.pointerId,
    originX: event.clientX,
    originY: event.clientY,
    pointerX: event.clientX,
    pointerY: event.clientY,
    reach,
    limits: frequencyLimits(start, transceiverCapabilities.value?.rxFrequencyRanges ?? []),
    state: {axis: dragAxis(null, props.dragAxisMode, 0, 0), base: {frequency: start, carry: 0}},
    frequency: start,
    lastTime: performance.now(),
    frame: requestAnimationFrame(onDragFrame),
    throttle: createSendThrottle<number>(SEND_INTERVAL),
  }
  dragFrequency.value = start
  slider.value = {x: event.clientX, y: event.clientY, axis: drag.state.axis, dx: 0, dy: 0, reach, offset: 0}
}

function onPointerMove(event: PointerEvent) {
  if (drag !== null) {
    if (event.pointerId !== drag.pointerId) return
    drag.pointerX = event.clientX
    drag.pointerY = event.clientY
    drag.state.axis = dragAxis(drag.state.axis, props.dragAxisMode, event.clientX - drag.originX, drag.originY - event.clientY)
    return
  }
  hovered.value = partAt(event)
}

function onPointerUp(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
}

function onPointerCancel(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
}

/**
 * One frame of the drag: the vertical lever moves the frequency for the time elapsed, whatever the refresh rate of the
 * screen, and the horizontal bar adds the offset of its position.
 */
function onDragFrame(now: number) {
  if (drag === null) return
  const elapsed = Math.min(0.1, Math.max(0, (now - drag.lastTime) / 1000))
  drag.lastTime = now

  const dx = drag.pointerX - drag.originX
  const dy = drag.originY - drag.pointerY
  const frame = dragFrame(drag.state, {dx, dy, reach: drag.reach, mode: mode.value, limits: drag.limits}, elapsed)
  drag.state = frame.state
  if (frame.frequency !== drag.frequency) {
    drag.frequency = frame.frequency
    dragFrequency.value = frame.frequency
    const toSend = drag.throttle.offer(frame.frequency, now)
    if (toSend !== null) agentControlStore.setFrequency(toSend)
  }
  slider.value = {x: drag.originX, y: drag.originY, axis: frame.state.axis, dx, dy, reach: drag.reach, offset: frame.offset}
  drag.frame = requestAnimationFrame(onDragFrame)
}

/** Stops the drag: the last frequency goes to the agent, and the display follows the agent again. */
function endDrag() {
  if (drag === null) return
  cancelAnimationFrame(drag.frame)
  const last = drag.throttle.flush()
  if (last !== null) agentControlStore.setFrequency(last)
  // Shown until the agent tells its own frequency, so that the display does not jump back
  if (vfoState.value !== null) vfoState.value.frequency = drag.frequency
  if (canvas.value?.hasPointerCapture(drag.pointerId)) canvas.value.releasePointerCapture(drag.pointerId)
  drag = null
  dragFrequency.value = null
  slider.value = null
}

/** The badge whose menu is open, if any. */
const openMenu = ref<BadgePart | null>(null)
/** Where the menu opens, in the viewport: under its badge. */
const menuTarget = ref<[number, number]>([0, 0])
/** The modes to choose from, taken when the menu opens: the ones the transceiver offers at the frequency. */
const modeChoices = ref<string[]>([])

/**
 * Opens the menu of a badge on the click, which comes after the release: opened at the release, the menu would take
 * that click for a click outside it, and close.
 */
function onClick(event: MouseEvent) {
  const part = partAt(event)
  if (part === 'mode' || part === 'filter') openBadgeMenu(part)
}

function openBadgeMenu(part: BadgePart) {
  const badge = badges[part]
  if (!canvas.value || !badge) return
  if (part === 'mode') modeChoices.value = agentControlStore.selectableModesForCurrentFrequency()
  const bounds = canvas.value.getBoundingClientRect()
  menuTarget.value = [bounds.left + badge.left + badge.width / 2, bounds.top + badge.top + badge.height]
  openMenu.value = part
}

function onMenuToggle(open: boolean) {
  if (!open) openMenu.value = null
}

function selectMode(choice: string) {
  agentControlStore.setMode(choice as VfoMode)
  openMenu.value = null
}

function selectFilterWidth(width: number) {
  agentControlStore.setFilterWidth(width)
  openMenu.value = null
}

/** The cursor of the canvas: a drag on the frequency, a click on the mode or the filter. */
const cursor = computed(() => {
  if (slider.value?.axis === 'vertical') return 'ns-resize'
  if (slider.value?.axis === 'horizontal') return 'ew-resize'
  if (slider.value !== null || hovered.value === 'frequency') return 'move'
  if (hovered.value === 'mode' || hovered.value === 'filter') return 'pointer'
  return 'default'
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
watch([filterText, widths], () => drawDisplay())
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
    @click="onClick"
    @contextmenu.prevent
  />
  <FrequencySlider
    v-if="slider"
    v-bind="slider"
    :speed="sliderSpeed"
    :span="sliderSpan"
    :color="highlightColor"
    :text-color="highlightTextColor"
    :track-color="secondaryTextColor"
  />
  <v-menu
    :model-value="openMenu !== null"
    :target="menuTarget"
    location="bottom center"
    @update:model-value="onMenuToggle"
  >
    <v-list
      v-if="openMenu === 'mode'"
      density="compact"
      class="badge-menu"
      :selected="[mode]"
    >
      <v-list-subheader>Mode</v-list-subheader>
      <v-list-item
        v-for="choice in modeChoices"
        :key="choice"
        :value="choice"
        :title="choice"
        color="primary"
        @click="selectMode(choice)"
      />
    </v-list>
    <v-list
      v-else
      density="compact"
      class="badge-menu"
      :selected="filterWidth === null ? [] : [filterWidth]"
    >
      <v-list-subheader>Filter width</v-list-subheader>
      <v-list-item
        v-for="width in widths"
        :key="width"
        :value="width"
        :title="formatFilterWidth(width)"
        :subtitle="width === normalWidth ? 'Normal' : undefined"
        color="primary"
        @click="selectFilterWidth(width)"
      >
        <template #prepend>
          <FilterIcon
            :ratio="filterShapeRatio(width, widths)"
            class="me-3"
          />
        </template>
      </v-list-item>
    </v-list>
  </v-menu>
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

// A rig can offer many modes: the list scrolls rather than leaving the screen
.badge-menu
  max-height: min(400px, 60vh)
  overflow-y: auto
</style>
