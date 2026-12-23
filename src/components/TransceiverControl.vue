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
import {Align, Direction, Display, Edge, FlexDirection, Gutter, loadYoga, Wrap, type Config, type Node, type Yoga} from 'yoga-layout/load'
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
import ReceiverControlMenu from '@/components/rig/ReceiverControlMenu.vue'
import {drawReceiverBadge} from '@/rig/receiverBadge'
import {
  availableControls,
  badgeText,
  controlName,
  dbChoices,
  dbValues,
  hasLevel,
  hasSwitch,
  isActive,
  levelRatio,
  NO_RECEIVER_CAPABILITIES,
  RECEIVER_CONTROLS,
  type ReceiverControl,
  type ReceiverState,
  rememberedLevel,
  showsLevelBar,
  snapLevel,
  toggleCommand,
} from '@/rig/receiverControls'
import {filterWidths, formatFilterWidth, normalFilterWidth} from '@/rig/filterWidth'
import {drawFilterBadge, filterShapeRatio} from '@/rig/filterBadge'
import {bandAt, bandBadgeText, receivableBands, type HamBand} from '@/rig/bands'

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
const {vfoState, transceiverCapabilities, receiverState} = storeToRefs(agentControlStore)
/** The frequency of a drag under way: shown in place of the one of the agent, which comes back late. */
const dragFrequency = ref<number | null>(null)
const frequency = computed(() => {
  const value = dragFrequency.value ?? vfoState.value?.frequency ?? 0
  if (vfoState.value === null || value === 0) return ''

  return value.toLocaleString('de-DE')
})
const mode = computed(() => vfoState.value?.mode ?? '')
/** The band of the frequency on the display, null outside the amateur bands. */
const band = computed(() => bandAt(dragFrequency.value ?? vfoState.value?.frequency ?? 0))
/** The bands to choose from: those the transceiver receives on. */
const bands = computed(() => receivableBands(transceiverCapabilities.value?.rxFrequencyRanges ?? []))
/** The widths of the receive filter in the current mode; empty when the mode has no choice, and then no badge. */
const widths = computed(() => filterWidths(transceiverCapabilities.value?.filters ?? [], mode.value))
const normalWidth = computed(() => normalFilterWidth(transceiverCapabilities.value?.filters ?? [], mode.value))
const filterWidth = computed(() => vfoState.value?.filterWidth ?? null)
const filterText = computed(() => filterWidth.value === null ? 'FIL' : formatFilterWidth(filterWidth.value))
/** Noise reduction, noise blanker, preamplifier, attenuator, RF gain and squelch: the badges the transceiver offers. */
const receiverCapabilities = computed(() => transceiverCapabilities.value?.receiver ?? NO_RECEIVER_CAPABILITIES)
const receiverControls = computed(() => availableControls(receiverCapabilities.value))
/** A level being set with the slider of a menu: shown in place of the one of the agent, which comes back late. */
const adjusting = ref<{control: ReceiverControl, value: number} | null>(null)
const shownReceiverState = computed<ReceiverState>(() => {
  if (adjusting.value === null) return receiverState.value
  return {
    ...receiverState.value,
    levels: {...receiverState.value.levels, [adjusting.value.control]: adjusting.value.value},
  }
})
/** The last level of each control that a tap can come back to, to come back to when it is switched on again by a tap. */
const lastLevels: Partial<Record<ReceiverControl, number>> = {}
watch(() => ({...receiverState.value.levels}), (levels) => {
  for (const [control, value] of Object.entries(levels) as [ReceiverControl, number][]) {
    if (rememberedLevel(control, receiverCapabilities.value, value)) lastLevels[control] = value
  }
}, {immediate: true})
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
  receiverBadgeWidth: 34,
  receiverBadgeHeight: 22,
}

/**
 * Under this width (CSS pixels, as a phone held upright), the badges go in a row above the frequency, which then
 * takes the whole width.
 */
const COMPACT_MAX_WIDTH = 600
const compactLayoutParameter: CompactLayoutParameter = {
  rootMargin: 8,
  rootPadding: 12,
  modeWidth: 72,
  filterWidth: 110,
  badgeHeight: 26,
  badgeGap: 8,
  receiverBadgeWidth: 34,
  receiverBadgeGap: 4,
  frequencyMinHeight: 40,
}

/** On a wide display, the badges of the receiver go by rows of this many, under the filter. */
const RECEIVER_BADGES_PER_ROW = 3
const RECEIVER_ROW_GAP = 4

/** The badge of the band, under the digits of the frequency. */
const BAND_BADGE_WIDTH = 64
const BAND_BADGE_HEIGHT = 22
const BAND_BADGE_GAP = 8

let resizeObserver: ResizeObserver | null = null
let yoga: Yoga | null = null

/** The clickable parts of the display. */
type DisplayPart = 'mode' | 'frequency' | 'filter' | 'band' | ReceiverControl
/** The clickable parts, as last drawn. */
let hitBoxes: HitBox<DisplayPart>[] = []
/** The badges that open a menu, and their rectangles as last drawn: a badge not shown has none. */
type BadgePart = 'mode' | 'filter' | 'band' | ReceiverControl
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
  receiverBadgeWidth: number
  receiverBadgeHeight: number
}

interface CompactLayoutParameter {
  rootMargin: number
  rootPadding: number
  modeWidth: number
  filterWidth: number
  badgeHeight: number
  badgeGap: number
  receiverBadgeWidth: number
  receiverBadgeGap: number
  frequencyMinHeight: number
}

interface DisplayLayout {
  config: Config
  rootNode: Node
  frequencyNode: Node
  modeContainerNode: Node
  modeNode: Node
  filterNode: Node
  /** The badges of the receiver, in the order of receiverControls. */
  receiverNodes: Node[]
  /** The margin and the padding of the root, under the content. */
  inset: number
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

  const displayLayout = cssWidth < COMPACT_MAX_WIDTH
    ? buildCompactLayout(yoga, cssWidth, cssHeight, compactLayoutParameter)
    : buildDisplayLayout(yoga, cssWidth, cssHeight, layoutParameter)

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
      const textBottom = drawDisplayFrequency(context, frequencyRect)
      const modeRect = absoluteRect(displayLayout.modeNode)
      drawMode(context, modeRect)
      // The lowest thing drawn: the display is as high as its content
      let contentBottom = Math.max(textBottom, modeRect.top + modeRect.height)
      hitBoxes = [{id: 'frequency', ...frequencyRect}, {id: 'mode', ...modeRect}]
      badges.mode = modeRect
      if (frequency.value !== '') {
        // Over the box of the frequency, which is taller than its digits: drawn after it, it is hit first
        const bandRect = {
          left: frequencyRect.left, top: textBottom + BAND_BADGE_GAP, width: BAND_BADGE_WIDTH, height: BAND_BADGE_HEIGHT,
        }
        drawReceiverBadge(context, bandRect, {
          text: bandBadgeText(band.value),
          active: band.value !== null,
          ratio: null,
          pressed: false,
          color: props.highlightColor,
          activeTextColor: props.highlightTextColor,
          fontFamily: displayFont,
        })
        badges.band = bandRect
        hitBoxes.push({id: 'band', ...bandRect})
        contentBottom = Math.max(contentBottom, bandRect.top + bandRect.height)
      }
      if (widths.value.length > 0) {
        const filterRect = absoluteRect(displayLayout.filterNode)
        drawFilter(context, filterRect)
        badges.filter = filterRect
        hitBoxes.push({id: 'filter', ...filterRect})
        contentBottom = Math.max(contentBottom, filterRect.top + filterRect.height)
      }
      receiverControls.value.forEach((control, index) => {
        const rect = absoluteRect(displayLayout.receiverNodes[index])
        drawReceiverBadge(context, rect, {
          text: badgeText(control, receiverCapabilities.value, shownReceiverState.value),
          active: isActive(control, receiverCapabilities.value, shownReceiverState.value),
          ratio: !showsLevelBar(control) ? null : levelRatio(control, receiverCapabilities.value, shownReceiverState.value),
          pressed: pressedBadge.value === control,
          color: props.highlightColor,
          activeTextColor: props.highlightTextColor,
          fontFamily: displayFont,
        })
        badges[control] = rect
        hitBoxes.push({id: control, ...rect})
        contentBottom = Math.max(contentBottom, rect.top + rect.height)
      })
      fitHeight(contentBottom + displayLayout.inset)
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

  // Under the filter: the badges of the receiver, RECEIVER_BADGES_PER_ROW side by side on each row
  const receiverNodes: Node[] = []
  const rowCount = Math.max(1, Math.ceil(receiverControls.value.length / RECEIVER_BADGES_PER_ROW))
  for (let row = 0; row < rowCount; row++) {
    const receiverRowNode = yogaEngine.Node.create(config)
    receiverRowNode.setFlexDirection(FlexDirection.Row)
    receiverRowNode.setMargin(Edge.Top, row === 0 ? parameter.badgeGap : RECEIVER_ROW_GAP)
    modeContainerNode.insertChild(receiverRowNode, 2 + row)
    const first = row * RECEIVER_BADGES_PER_ROW
    const last = Math.min(receiverControls.value.length, first + RECEIVER_BADGES_PER_ROW)
    for (let index = first; index < last; index++) {
      const node = yogaEngine.Node.create(config)
      node.setWidth(parameter.receiverBadgeWidth)
      node.setHeight(parameter.receiverBadgeHeight)
      if (index > first) {
        node.setMargin(Edge.Left, (parameter.modeWidth - parameter.receiverBadgeWidth * RECEIVER_BADGES_PER_ROW) / (RECEIVER_BADGES_PER_ROW - 1))
      }
      receiverRowNode.insertChild(node, index - first)
      receiverNodes.push(node)
    }
  }

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeContainerNode, modeNode, filterNode, receiverNodes,
    inset: parameter.rootMargin + parameter.rootPadding,
  }
}

/**
 * The layout of a narrow display: the badges in a row at the top, wrapping when they do not fit, and the frequency
 * under them across the whole width.
 */
function buildCompactLayout(
  yogaEngine: Yoga,
  canvasWidth: number,
  canvasHeight: number,
  parameter: CompactLayoutParameter,
): DisplayLayout {
  const config = yogaEngine.Config.create()
  config.setUseWebDefaults(false)

  const rootNode = yogaEngine.Node.create(config)
  rootNode.setWidth(canvasWidth - parameter.rootMargin * 2)
  rootNode.setHeight(canvasHeight - parameter.rootMargin * 2)
  rootNode.setMargin(Edge.All, parameter.rootMargin)
  rootNode.setPadding(Edge.All, parameter.rootPadding)
  rootNode.setFlexDirection(FlexDirection.Column)

  const badgeRowNode = yogaEngine.Node.create(config)
  badgeRowNode.setFlexDirection(FlexDirection.Row)
  badgeRowNode.setFlexWrap(Wrap.Wrap)
  badgeRowNode.setAlignItems(Align.Center)
  badgeRowNode.setGap(Gutter.All, parameter.badgeGap)
  rootNode.insertChild(badgeRowNode, 0)

  const modeNode = yogaEngine.Node.create(config)
  modeNode.setWidth(parameter.modeWidth)
  modeNode.setHeight(parameter.badgeHeight)
  badgeRowNode.insertChild(modeNode, 0)

  // A badge not shown takes no room in the row
  const filterNode = yogaEngine.Node.create(config)
  filterNode.setWidth(parameter.filterWidth)
  filterNode.setHeight(parameter.badgeHeight)
  if (widths.value.length === 0) filterNode.setDisplay(Display.None)
  badgeRowNode.insertChild(filterNode, 1)

  // NR, NB and PRE stay together, closer to one another than to the other badges
  const receiverGroupNode = yogaEngine.Node.create(config)
  receiverGroupNode.setFlexDirection(FlexDirection.Row)
  receiverGroupNode.setGap(Gutter.Column, parameter.receiverBadgeGap)
  if (receiverControls.value.length === 0) receiverGroupNode.setDisplay(Display.None)
  badgeRowNode.insertChild(receiverGroupNode, 2)
  const receiverNodes = receiverControls.value.map((_, index) => {
    const node = yogaEngine.Node.create(config)
    node.setWidth(parameter.receiverBadgeWidth)
    node.setHeight(parameter.badgeHeight)
    receiverGroupNode.insertChild(node, index)
    return node
  })

  // The frequency takes the rest of the height
  const frequencyNode = yogaEngine.Node.create(config)
  frequencyNode.setMinHeight(parameter.frequencyMinHeight)
  frequencyNode.setMargin(Edge.Top, parameter.badgeGap)
  frequencyNode.setFlexGrow(1)
  rootNode.insertChild(frequencyNode, 1)

  rootNode.calculateLayout(canvasWidth, canvasHeight, Direction.LTR)

  return {
    config, rootNode, frequencyNode, modeContainerNode: badgeRowNode, modeNode, filterNode, receiverNodes,
    inset: parameter.rootMargin + parameter.rootPadding,
  }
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

/** The frequency across the width of its box, at its top. Returns the bottom of the digits. */
function drawDisplayFrequency(context: CanvasRenderingContext2D, layout: Rect): number {
  const fontHeight = estimateFontHeightForWidth(context, layout.width, frequency.value, displayFont)

  context.font = `${fontHeight}px ${displayFont}`
  context.textAlign = 'left'
  context.textBaseline = 'top'
  context.fillStyle = props.primaryTextColor
  const digits = context.measureText(frequency.value).actualBoundingBoxDescent || fontHeight
  context.fillText(frequency.value, layout.left, layout.top)
  return layout.top + digits
}

/**
 * The height of the display, in CSS pixels, once drawn: that of its content, which follows the width (the digits
 * fill it). Null until the first draw, which takes the height of the stylesheet.
 */
const displayHeight = ref<number | null>(null)

/**
 * Sets the height of the display to that of its content. The canvas then resizes and is drawn again, at the same
 * width and so with the same content: the second draw changes nothing.
 */
function fitHeight(height: number) {
  const wanted = Math.ceil(height)
  if (displayHeight.value === null || Math.abs(displayHeight.value - wanted) >= 1) displayHeight.value = wanted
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
  if (isReceiverControl(part)) {
    startLongPress(event, part)
    return
  }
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
  if (longPress !== null && event.pointerId === longPress.pointerId && !longPress.fired) {
    if (Math.hypot(event.clientX - longPress.x, event.clientY - longPress.y) > LONG_PRESS_SLOP) cancelLongPress()
  }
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
  if (longPress !== null && event.pointerId === longPress.pointerId) releaseLongPress()
}

/**
 * A touch is captured by the display at its press, and released after the release: that must not end the press on a
 * badge, whose click comes next. Only a drag on the frequency ends there.
 */
function onLostPointerCapture(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
}

function onPointerCancel(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
  if (longPress !== null && event.pointerId === longPress.pointerId) {
    releaseLongPress()
    longPress = null
  }
}

/** A press on a badge of the receiver: a tap switches it, a long press opens its menu. */
const LONG_PRESS_DELAY = 600
/** A press that moves farther than this is no longer a tap nor a long press. */
const LONG_PRESS_SLOP = 10

interface LongPress {
  part: ReceiverControl
  pointerId: number
  x: number
  y: number
  timer: ReturnType<typeof setTimeout> | null
  /** The menu opened: the click that follows the release must not switch the control. */
  fired: boolean
  /** The press moved away: neither a tap nor a long press. */
  cancelled: boolean
}

let longPress: LongPress | null = null
/** The badge held long enough to open its menu, drawn lighter as feedback. */
const pressedBadge = ref<ReceiverControl | null>(null)
/**
 * Until when the context menu of the browser is held back: a long touch press fires one, and the menu of the badge,
 * already open, would take it for a click outside it, and close.
 */
let holdContextMenuUntil = 0

function isReceiverControl(part: DisplayPart | null): part is ReceiverControl {
  return part !== null && (RECEIVER_CONTROLS as readonly string[]).includes(part)
}

function startLongPress(event: PointerEvent, part: ReceiverControl) {
  holdContextMenuUntil = Infinity
  // A right click opens the menu at once
  if (event.pointerType === 'mouse' && event.button === 2) {
    longPress = {part, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: null, fired: true, cancelled: false}
    openBadgeMenu(part)
    return
  }
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const press: LongPress = {
    part, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: null, fired: false, cancelled: false,
  }
  press.timer = setTimeout(() => {
    press.timer = null
    press.fired = true
    pressedBadge.value = press.part
    navigator.vibrate?.(15)
    openBadgeMenu(press.part)
  }, LONG_PRESS_DELAY)
  longPress = press
}

function cancelLongPress() {
  if (longPress === null) return
  if (longPress.timer !== null) clearTimeout(longPress.timer)
  longPress.timer = null
  longPress.cancelled = true
}

/** The release of a press on a badge: the click that follows decides between a tap and the end of a long press. */
function releaseLongPress() {
  if (longPress?.timer != null) clearTimeout(longPress.timer)
  if (longPress) longPress.timer = null
  pressedBadge.value = null
  holdContextMenuUntil = performance.now() + 500
}

function onWindowContextMenu(event: Event) {
  if (performance.now() < holdContextMenuUntil) {
    event.preventDefault()
    event.stopPropagation()
  }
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
/**
 * The badge whose menu shows in the menu: the last one opened. It stays while the menu fades out, so that the menu
 * does not show the content of another badge as it closes.
 */
const shownMenu = ref<BadgePart | null>(null)
watch(openMenu, (part) => {
  if (part !== null) shownMenu.value = part
})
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
  const press = longPress
  longPress = null
  if (isReceiverControl(part)) {
    if (press !== null && press.part === part && !press.fired && !press.cancelled) toggleReceiverControl(part)
    return
  }
  if (part === 'mode' || part === 'filter' || part === 'band') openBadgeMenu(part)
}

function toggleReceiverControl(control: ReceiverControl) {
  const command = toggleCommand(control, receiverCapabilities.value, receiverState.value, lastLevels)
  if (command === null) return
  if (command.kind === 'function') agentControlStore.setReceiverFunction(command.control, command.enabled)
  else agentControlStore.setReceiverLevel(command.control, command.value)
}

/** At most one level per interval goes to the agent while the slider moves: the rig is set at each one. */
const LEVEL_SEND_INTERVAL = 100
let levelThrottle = createSendThrottle<number>(LEVEL_SEND_INTERVAL)

function onReceiverLevel(control: ReceiverControl, value: number, final: boolean) {
  const capability = receiverCapabilities.value.levels[control]
  if (!capability) return
  const snapped = snapLevel(value, capability)
  if (final) {
    levelThrottle.flush()
    agentControlStore.setReceiverLevel(control, snapped)
    adjusting.value = null
    levelThrottle = createSendThrottle<number>(LEVEL_SEND_INTERVAL)
    return
  }
  adjusting.value = {control, value: snapped}
  const toSend = levelThrottle.offer(snapped, performance.now())
  if (toSend !== null) agentControlStore.setReceiverLevel(control, toSend)
}

function onReceiverSwitch(control: ReceiverControl, enabled: boolean) {
  if (control === 'nr' || control === 'nb') agentControlStore.setReceiverFunction(control, enabled)
}

function selectDb(control: ReceiverControl, value: number) {
  agentControlStore.setReceiverLevel(control, value)
  openMenu.value = null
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
  if (open) return
  openMenu.value = null
  // A slider left without its release: its last level goes out
  if (adjusting.value !== null) onReceiverLevel(adjusting.value.control, adjusting.value.value, true)
}

function selectMode(choice: string) {
  agentControlStore.setMode(choice as VfoMode)
  openMenu.value = null
}

function selectBand(choice: HamBand) {
  agentControlStore.setBand(choice)
  openMenu.value = null
}

function selectFilterWidth(width: number) {
  agentControlStore.setFilterWidth(width)
  openMenu.value = null
}

/** The cursor of the canvas: a drag on the frequency, a click on a badge. */
const cursor = computed(() => {
  if (slider.value?.axis === 'vertical') return 'ns-resize'
  if (slider.value?.axis === 'horizontal') return 'ew-resize'
  if (slider.value !== null || hovered.value === 'frequency') return 'move'
  if (hovered.value === 'mode' || hovered.value === 'filter' || hovered.value === 'band' || isReceiverControl(hovered.value)) return 'pointer'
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

// In the capture of the window, before the click outside of the menus, which listens on the document
window.addEventListener('contextmenu', onWindowContextMenu, true)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  endDrag()
  if (longPress?.timer != null) clearTimeout(longPress.timer)
  window.removeEventListener('contextmenu', onWindowContextMenu, true)
})

watch(props, () => drawDisplay())
watch(frequency, () => drawDisplay())
watch([mode, band], () => drawDisplay())
watch([filterText, widths], () => drawDisplay())
watch([receiverControls, shownReceiverState, pressedBadge], () => drawDisplay(), {deep: true})
</script>

<template>
  <canvas
    ref="canvas"
    class="transceiver-control"
    :style="{cursor, height: displayHeight === null ? undefined : `${displayHeight}px`}"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onLostPointerCapture"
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
    :close-on-content-click="false"
    @update:model-value="onMenuToggle"
  >
    <ReceiverControlMenu
      v-if="shownMenu === 'nr' || shownMenu === 'nb' || shownMenu === 'rf' || shownMenu === 'sql'"
      :control="shownMenu"
      :switchable="hasSwitch(shownMenu, receiverCapabilities)"
      :active="isActive(shownMenu, receiverCapabilities, shownReceiverState)"
      :level="hasLevel(shownMenu, receiverCapabilities) ? receiverCapabilities.levels[shownMenu] : undefined"
      :value="shownReceiverState.levels[shownMenu]"
      @switch="(enabled) => shownMenu && onReceiverSwitch(shownMenu, enabled)"
      @level="(value, final) => shownMenu && onReceiverLevel(shownMenu, value, final)"
    />
    <v-list
      v-else-if="shownMenu === 'pre' || shownMenu === 'att'"
      density="compact"
      class="badge-menu"
      :selected="[Math.round(shownReceiverState.levels[shownMenu] ?? 0)]"
    >
      <v-list-subheader>{{ controlName(shownMenu) }}</v-list-subheader>
      <v-list-item
        v-for="value in dbChoices(dbValues(shownMenu, receiverCapabilities))"
        :key="value"
        :value="value"
        :title="value === 0 ? 'Off' : `${value} dB`"
        color="primary"
        @click="selectDb(shownMenu, value)"
      />
    </v-list>
    <v-card
      v-else-if="shownMenu === 'band'"
      class="badge-menu pa-2"
    >
      <v-card-subtitle class="px-1 pb-2">
        Band
      </v-card-subtitle>
      <div class="band-grid">
        <v-btn
          v-for="choice in bands"
          :key="choice.name"
          :color="choice.name === band?.name ? 'primary' : undefined"
          :variant="choice.name === band?.name ? 'flat' : 'tonal'"
          class="text-none"
          size="small"
          @click="selectBand(choice)"
        >
          {{ choice.name }}
        </v-btn>
      </div>
    </v-card>
    <v-card
      v-else-if="shownMenu === 'mode'"
      class="badge-menu pa-2"
    >
      <v-card-subtitle class="px-1 pb-2">
        Mode
      </v-card-subtitle>
      <div class="mode-grid">
        <v-btn
          v-for="choice in modeChoices"
          :key="choice"
          :color="choice === mode ? 'primary' : undefined"
          :variant="choice === mode ? 'flat' : 'tonal'"
          size="small"
          @click="selectMode(choice)"
        >
          {{ choice }}
        </v-btn>
      </div>
    </v-card>
    <v-list
      v-else-if="shownMenu === 'filter'"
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

// Until the first draw: the display then takes the height of its content
@media (max-width: 599px)
  .transceiver-control
    height: 220px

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

// The bands in a mosaic, four to a row, from the lowest to the highest
.band-grid
  display: grid
  grid-template-columns: repeat(4, 64px)
  gap: 6px

// The modes in a mosaic too, three to a row: their names are longer (PKTUSB)
.mode-grid
  display: grid
  grid-template-columns: repeat(3, 84px)
  gap: 6px
</style>
