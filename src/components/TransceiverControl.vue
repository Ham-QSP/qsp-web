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
import {usePreferencesStore} from '@/stores/preferences'
import {useTransmitStore} from '@/stores/transmit'
import tokens from '@ham-qsp/qsp-style/tokens.json'
import {loadYoga, type Yoga} from 'yoga-layout/load'
import {BAND_BADGE_WIDTH, freeLayout, layoutDisplay} from '@/rig/displayLayout'
import {absoluteRect, hitTest, type HitBox, type Rect, widened} from '@/rig/displayHitTest'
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
} from '@/rig/frequencyDrag'
import FrequencySlider from '@/components/rig/FrequencySlider.vue'
import FilterIcon from '@/components/rig/FilterIcon.vue'
import ReceiverControlMenu from '@/components/rig/ReceiverControlMenu.vue'
import TransmitControlMenu from '@/components/rig/TransmitControlMenu.vue'
import {DIMMED_ALPHA, drawReceiverBadge} from '@/rig/receiverBadge'
import {useLongPress} from '@/rig/longPress'
import {usePttKey} from '@/rig/pttKey'
import {nextBadgeChange, transmitBadge} from '@/rig/transmitBadge'
import {
  availableTransmitControls,
  hasTransmitSwitch,
  isOnTheAir,
  isTransmitControlActive,
  TRANSMIT_CONTROLS,
  type TransmitControl,
  type TransmitLevel,
  transmitLevelRatio,
  type TransmitSettings,
  transmitToggle,
} from '@/rig/transmitControls'
import {MIC_GAIN_MAX_DB, MIC_GAIN_MIN_DB} from '@/preferences/audioDeviceChoice'
import {
  availableControls,
  badgeText,
  controlName,
  dbChoices,
  dbValues,
  hasLevel,
  hasSwitch,
  isActive,
  type LevelCapability,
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
  /** Something covers the display: the space bar does not transmit. */
  covered?: boolean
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
const {vfoState, transceiverCapabilities, receiverState, transmitStatus, transmitSettings} = storeToRefs(agentControlStore)
const transmitStore = useTransmitStore()
const preferencesStore = usePreferencesStore()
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
const adjusting = ref<{control: ReceiverControl | TransmitLevel, value: number} | null>(null)
const shownReceiverState = computed<ReceiverState>(() => {
  if (adjusting.value === null || !isReceiverControl(adjusting.value.control)) return receiverState.value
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

/** What the agent offers for transmitting; null when the rig cannot, or with an agent that knows nothing of it. */
const transmitCapabilities = computed(() => transceiverCapabilities.value?.transmit ?? null)
/** The transmit settings this client may change: none for a simple member. */
const transmitControls = computed(() => availableTransmitControls(transmitCapabilities.value))
const canTransmit = computed(() => transmitCapabilities.value?.allowed === true)
const onTheAir = computed(() => isOnTheAir(transmitStatus.value))
/** A simple member sees TX only while somebody is on the air. */
const showTransmit = computed(() => transmitCapabilities.value !== null && (canTransmit.value || onTheAir.value))
const shownTransmitSettings = computed<TransmitSettings>(() => {
  if (adjusting.value === null || isReceiverControl(adjusting.value.control)) return transmitSettings.value
  return {
    ...transmitSettings.value,
    levels: {...transmitSettings.value.levels, [adjusting.value.control]: adjusting.value.value},
  }
})
/** The last level of the compressor above its lowest one, to come back to with a tap when the rig has no switch. */
let lastCompressor: number | undefined
watch(() => transmitSettings.value.levels.cmp, (value) => {
  if (value !== undefined && value > (transmitCapabilities.value?.levels.cmp?.min ?? 0)) lastCompressor = value
}, {immediate: true})

/** The time the TX badge is drawn for, moved on when its countdown changes. */
const now = ref(Date.now())
let badgeTimer: ReturnType<typeof setTimeout> | undefined
function refreshTransmitBadge() {
  clearTimeout(badgeTimer)
  now.value = Date.now()
  const change = nextBadgeChange(transmitStatus.value, transmitCapabilities.value, now.value, transmitStore.stateUnknown)
  if (change !== null) badgeTimer = setTimeout(refreshTransmitBadge, change)
}
watch([transmitStatus, transmitCapabilities, () => transmitStore.stateUnknown], refreshTransmitBadge, {immediate: true})
/** From the state of the agent only, never from the gesture: the badge says what the rig does. */
const shownTransmitBadge = computed(
  () => transmitBadge(transmitStatus.value, transmitCapabilities.value, now.value, transmitStore.stateUnknown))

/** The same for a screen reader, which sees nothing of the canvas; null when the rig cannot transmit. */
const spokenState = computed(() => {
  if (transmitCapabilities.value === null) return null
  const {activity, own} = transmitStatus.value
  if (activity === 'receive') return 'Receiving'
  if (!own) return 'Somebody else is on the air'
  return activity === 'tune' ? 'Tuning' : 'On the air'
})
/** Only the changes are said, not the state found at the start. */
const announcement = ref('')
watch(spokenState, (state, before) => {
  announcement.value = state === null || before === null ? '' : state
})

const displayFont = tokens.font.mono
/** The badge of the band, under the digits of the frequency. */
const BAND_BADGE_HEIGHT = 22
const BAND_BADGE_GAP = 8

let resizeObserver: ResizeObserver | null = null
let yoga: Yoga | null = null

/** The badges a tap switches, and whose menu opens on a long press, but for the antenna tuner: see holdBadge. */
type ControlPart = ReceiverControl | TransmitControl
/** The badges that open a menu, and their rectangles as last drawn: a badge not shown has none. */
type BadgePart = 'mode' | 'filter' | 'band' | ControlPart
/** The clickable parts of the display. */
type DisplayPart = 'frequency' | 'tx' | BadgePart
/** The clickable parts, as last drawn. */
let hitBoxes: HitBox<DisplayPart>[] = []
let badges: Partial<Record<BadgePart, Rect>> = {}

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

  const displayLayout = layoutDisplay(yoga, cssWidth, cssHeight, {
    receiverCount: receiverControls.value.length,
    showTransmit: showTransmit.value,
    transmitCount: transmitControls.value.length,
  })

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
      const bandTop = textBottom + BAND_BADGE_GAP
      const besideBand = displayLayout.modeBesideBand
      const modeRect = absoluteRect(displayLayout.modeNode)
      if (besideBand) modeRect.top = bandTop
      drawMode(context, modeRect)
      // The lowest thing drawn: the display is as high as its content
      let contentBottom = Math.max(textBottom, modeRect.top + modeRect.height)
      hitBoxes = [{id: 'frequency', ...frequencyRect}, {id: 'mode', ...modeRect}]
      badges.mode = modeRect
      if (frequency.value !== '') {
        // Over the box of the frequency, which is taller than its digits: drawn after it, it is hit first
        const bandRect = {
          left: frequencyRect.left, top: bandTop, width: BAND_BADGE_WIDTH,
          height: besideBand ? modeRect.height : BAND_BADGE_HEIGHT,
        }
        drawReceiverBadge(context, bandRect, {
          text: bandBadgeText(band.value),
          active: band.value !== null,
          ratio: null,
          dimmed: onTheAir.value,
          color: props.highlightColor,
          activeTextColor: props.highlightTextColor,
          dimmedTextColor: props.primaryTextColor,
          fontFamily: displayFont,
        })
        badges.band = bandRect
        hitBoxes.push({id: 'band', ...bandRect})
        contentBottom = Math.max(contentBottom, bandRect.top + bandRect.height)
      }
      if (widths.value.length > 0) {
        const filterRect = absoluteRect(displayLayout.filterNode)
        if (besideBand) filterRect.top = bandTop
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
          dimmed: longPress.held.value === control,
          color: props.highlightColor,
          activeTextColor: props.highlightTextColor,
          fontFamily: displayFont,
        })
        badges[control] = rect
        hitBoxes.push({id: control, ...rect})
        contentBottom = Math.max(contentBottom, rect.top + rect.height)
      })
      if (displayLayout.transmitNode !== null) {
        const rect = absoluteRect(displayLayout.transmitNode)
        const {text, filled, dimmed} = shownTransmitBadge.value
        drawReceiverBadge(context, rect, {
          text, active: filled, dimmed, ratio: null,
          color: props.alertColor, activeTextColor: props.backgroundColor, dimmedTextColor: props.primaryTextColor,
          fontFamily: displayFont,
        })
        hitBoxes.push({id: 'tx', ...widened(rect, displayLayout.transmitReach)})
        contentBottom = Math.max(contentBottom, rect.top + rect.height)
      }
      const capabilities = transmitCapabilities.value
      if (capabilities !== null) {
        displayLayout.transmitNodes.forEach((node, index) => {
          const control = transmitControls.value[index]
          const rect = absoluteRect(node)
          // The rig transmits for the tuner: red as TX, from the state of the agent only
          const tuning = control === 'tun' && transmitStatus.value.activity === 'tune'
          drawReceiverBadge(context, rect, {
            text: control.toUpperCase(),
            active: tuning || isTransmitControlActive(control, capabilities, shownTransmitSettings.value),
            ratio: transmitLevelRatio(control, capabilities, shownTransmitSettings.value),
            dimmed: tuning ? shownTransmitBadge.value.dimmed : longPress.held.value === control,
            color: tuning ? props.alertColor : props.warningColor,
            activeTextColor: props.backgroundColor,
            dimmedTextColor: tuning ? props.primaryTextColor : undefined,
            fontFamily: displayFont,
          })
          badges[control] = rect
          hitBoxes.push({id: control, ...rect})
          contentBottom = Math.max(contentBottom, rect.top + rect.height)
        })
      }
      fitHeight(contentBottom + displayLayout.inset)
    }
  } finally {
    freeLayout(displayLayout)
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

/** The frequency across the width of its box, at its top, dimmed while it cannot change. Returns the bottom of the digits. */
function drawDisplayFrequency(context: CanvasRenderingContext2D, layout: Rect): number {
  const fontHeight = estimateFontHeightForWidth(context, layout.width, frequency.value, displayFont)

  context.save()
  if (onTheAir.value) context.globalAlpha = DIMMED_ALPHA
  context.font = `${fontHeight}px ${displayFont}`
  context.textAlign = 'left'
  context.textBaseline = 'top'
  context.fillStyle = props.primaryTextColor
  const digits = context.measureText(frequency.value).actualBoundingBoxDescent || fontHeight
  context.fillText(frequency.value, layout.left, layout.top)
  context.restore()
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
// Without waiting for the ResizeObserver: it says nothing of a height that changes and comes back within a frame, and
// the last drawing would stay stretched
watch(displayHeight, () => drawDisplay(), {flush: 'post'})

/** The mode, dimmed while it cannot change, but for its text. */
function drawMode(context: CanvasRenderingContext2D, modeLayout: Rect) {
  const modeLeft = modeLayout.left
  const modeTop = modeLayout.top

  context.save()
  if (onTheAir.value) context.globalAlpha = DIMMED_ALPHA
  context.fillStyle = props.highlightColor
  context.beginPath()
  context.roundRect(modeLeft, modeTop, modeLayout.width, modeLayout.height, 5)
  context.fill()
  context.font = `bold 16px ${displayFont}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = onTheAir.value ? props.primaryTextColor : props.highlightTextColor
  context.globalAlpha = 1
  context.fillText(mode.value, modeLeft + modeLayout.width / 2, modeTop + modeLayout.height / 2)
  context.restore()
}

function drawFilter(context: CanvasRenderingContext2D, layout: Rect) {
  drawFilterBadge(context, layout, {
    text: filterText.value,
    ratio: filterShapeRatio(filterWidth.value, widths.value),
    dimmed: onTheAir.value,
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

function onPointerDown(event: PointerEvent) {
  if (transmitPointer !== null) {
    // The pointer that holds TX is pressed again: its release was lost. Another one is a second finger, ignored
    if (event.pointerId === transmitPointer) interruptTransmit()
    return
  }
  pressedTransmit = false
  const part = partAt(event)
  if (part === 'tx') {
    pressTransmit(event)
    return
  }
  if (isControl(part)) {
    longPress.down(event, part)
    return
  }
  if (part !== 'frequency' || drag !== null || vfoState.value === null || onTheAir.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return

  event.preventDefault()
  const display = canvas.value!
  display.setPointerCapture(event.pointerId)
  const start = vfoState.value.frequency
  const reach = barReach(event.clientX, display.getBoundingClientRect())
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
  longPress.move(event)
  // With another button still pressed, a mouse tells the release of the main one with a move
  if (event.pointerType === 'mouse' && event.button === 0 && (event.buttons & 1) === 0) releaseTransmit(event)
  if (drag !== null) {
    if (event.pointerId !== drag.pointerId) return
    drag.pointerX = event.clientX
    drag.pointerY = event.clientY
    drag.state.axis = dragAxis(drag.state.axis, props.dragAxisMode, event.clientX - drag.originX, drag.originY - event.clientY)
    return
  }
  hovered.value = partAt(event)
}

function onPointerLeave(event: PointerEvent) {
  hovered.value = null
  // The release of a mouse outside the display is not told: the press must not become a long one
  longPress.move(event)
}

function onPointerUp(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
  longPress.up(event)
  releaseTransmit(event)
}

/**
 * A touch is captured by the display at its press, and released after the release: that must not end the press on a
 * badge, whose click comes next. Only a drag on the frequency, and a press on TX without its release, end there.
 */
function onLostPointerCapture(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
  if (event.pointerId === transmitPointer) interruptTransmit()
}

function onPointerCancel(event: PointerEvent) {
  if (drag !== null && event.pointerId === drag.pointerId) endDrag()
  longPress.cancel(event)
  if (event.pointerId === transmitPointer) interruptTransmit()
}

/** The pointer that holds TX, until its release; null when none does. */
let transmitPointer: number | null = null
/** The last press was on TX: the click that follows it is not for the part under the pointer. */
let pressedTransmit = false

/** The press goes to the transmit store, which knows whether this client may transmit. */
function pressTransmit(event: PointerEvent) {
  if (event.button !== 0) return
  // A second finger, or a click with Ctrl (a right click on a Mac), never starts, but must be able to stop
  if (!event.isPrimary || event.ctrlKey || drag !== null) {
    if (!transmitStore.stop()) return
    event.preventDefault()
    pressedTransmit = true
    return
  }
  event.preventDefault()
  // The release then comes here wherever the pointer is
  canvas.value!.setPointerCapture(event.pointerId)
  pttKey.forget()
  transmitPointer = event.pointerId
  pressedTransmit = true
  transmitStore.press()
}

function releaseTransmit(event: PointerEvent) {
  if (event.pointerId !== transmitPointer) return
  transmitPointer = null
  transmitStore.release()
}

/** The release of TX may never come: the store stops what was only held. */
function interruptTransmit() {
  if (transmitPointer === null) return
  transmitPointer = null
  transmitStore.cancel()
}

/** The space bar does as the TX badge. The last of the two pressed is the one whose release counts. */
const pttKey = usePttKey({
  enabled: () => !props.covered && (canTransmit.value || transmitStatus.value.own),
  press: () => {
    // As for the badge, a drag on the frequency lets it stop only
    if (drag !== null) {
      transmitStore.stop()
      return false
    }
    transmitPointer = null
    transmitStore.press()
    return true
  },
  release: () => transmitStore.release(),
  interrupt: () => transmitStore.cancel(),
})

function onWindowBlur() {
  interruptTransmit()
  pttKey.interrupt()
}

function onVisibilityChange() {
  if (document.visibilityState === 'hidden') onWindowBlur()
}

const longPress = useLongPress<ControlPart>(openBadgeMenu, holdBadge)

/** A long press on the antenna tuner starts a tuning when the rig can; on another badge it opens the menu. */
function holdBadge(control: ControlPart) {
  if (control !== 'tun' || transmitCapabilities.value?.tune !== true) openBadgeMenu(control)
  else if (!onTheAir.value) transmitStore.tune()
}

function isReceiverControl(part: DisplayPart | null): part is ReceiverControl {
  return part !== null && (RECEIVER_CONTROLS as readonly string[]).includes(part)
}

function isTransmitControl(part: DisplayPart | null): part is TransmitControl {
  return part !== null && (TRANSMIT_CONTROLS as readonly string[]).includes(part)
}

function isControl(part: DisplayPart | null): part is ControlPart {
  return isReceiverControl(part) || isTransmitControl(part)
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

/**
 * Stops the drag: the last frequency goes to the agent, and the display follows the agent again. Once the rig is on the
 * air it is too late for another frequency: the one of the agent shows.
 */
function endDrag() {
  if (drag === null) return
  cancelAnimationFrame(drag.frame)
  if (!onTheAir.value) {
    const last = drag.throttle.flush()
    if (last !== null) agentControlStore.setFrequency(last)
    // Shown until the agent tells its own frequency, so that the display does not jump back
    if (vfoState.value !== null) vfoState.value.frequency = drag.frequency
  }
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
  if (pressedTransmit) {
    pressedTransmit = false
    return
  }
  const part = partAt(event)
  if (isControl(part)) {
    if (!longPress.tapped(part)) return
    if (isReceiverControl(part)) toggleReceiverControl(part)
    else tapTransmitControl(part)
    return
  }
  longPress.tapped(null)
  if ((part === 'mode' || part === 'filter' || part === 'band') && !onTheAir.value) openBadgeMenu(part)
}

function toggleReceiverControl(control: ReceiverControl) {
  const command = toggleCommand(control, receiverCapabilities.value, receiverState.value, lastLevels)
  if (command === null) return
  if (command.kind === 'function') agentControlStore.setReceiverFunction(command.control, command.enabled)
  else agentControlStore.setReceiverLevel(command.control, command.value)
}

function tapTransmitControl(control: TransmitControl) {
  if (transmitCapabilities.value === null) return
  const command = transmitToggle(control, transmitCapabilities.value, transmitSettings.value, lastCompressor)
  if (command === null) openBadgeMenu(control)
  else if (command.kind === 'function') agentControlStore.setTransmitFunction(command.control, command.enabled)
  else agentControlStore.setTransmitLevel(command.control, command.value)
}

/** At most one level per interval goes to the agent while the slider moves: the rig is set at each one. */
const LEVEL_SEND_INTERVAL = 100
let levelThrottle = createSendThrottle<number>(LEVEL_SEND_INTERVAL)

/** A level of the rig while its slider moves, then at its release (final). */
function slideLevel(
  control: ReceiverControl | TransmitLevel,
  capability: LevelCapability,
  value: number,
  final: boolean,
  send: (value: number) => void,
) {
  const snapped = snapLevel(value, capability)
  if (final) {
    levelThrottle.flush()
    send(snapped)
    adjusting.value = null
    levelThrottle = createSendThrottle<number>(LEVEL_SEND_INTERVAL)
    return
  }
  adjusting.value = {control, value: snapped}
  const toSend = levelThrottle.offer(snapped, performance.now())
  if (toSend !== null) send(toSend)
}

function onReceiverLevel(control: ReceiverControl, value: number, final: boolean) {
  const capability = receiverCapabilities.value.levels[control]
  if (capability) slideLevel(control, capability, value, final, (level) => agentControlStore.setReceiverLevel(control, level))
}

/** The microphone gain is applied in the browser: nothing goes to the rig. */
const MIC_GAIN_RANGE = {min: MIC_GAIN_MIN_DB, max: MIC_GAIN_MAX_DB, step: 1}

function onTransmitLevel(control: TransmitControl, value: number, final: boolean) {
  if (control === 'mic') {
    preferencesStore.setMicGain(value)
    return
  }
  if (control === 'tun') return
  const capability = transmitCapabilities.value?.levels[control]
  if (capability) slideLevel(control, capability, value, final, (level) => agentControlStore.setTransmitLevel(control, level))
}

function onTransmitSwitch(control: TransmitControl, enabled: boolean) {
  if (control === 'cmp' || control === 'tun') agentControlStore.setTransmitFunction(control, enabled)
}

/** What the menu of a transmit setting shows; null for another menu. */
const transmitMenu = computed(() => {
  const control = shownMenu.value
  const capabilities = transmitCapabilities.value
  if (!isTransmitControl(control) || capabilities === null) return null
  const range = control === 'pwr' || control === 'cmp' ? capabilities.levels[control] : undefined
  return {
    control,
    switchable: hasTransmitSwitch(control, capabilities),
    active: isTransmitControlActive(control, capabilities, shownTransmitSettings.value),
    level: control === 'mic' ? MIC_GAIN_RANGE : range?.settable ? range : undefined,
    value: control === 'mic' ? preferencesStore.micGainDb : control === 'tun' ? undefined : shownTransmitSettings.value.levels[control],
    tunable: control === 'tun' && capabilities.tune,
    onTheAir: onTheAir.value,
  }
})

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
  if (adjusting.value === null) return
  const {control, value} = adjusting.value
  if (isReceiverControl(control)) onReceiverLevel(control, value, true)
  else onTransmitLevel(control, value, true)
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

// Somebody goes on the air: the frequency, the mode, the filter and the band can no longer change
watch(onTheAir, (air) => {
  if (!air) return
  endDrag()
  if (openMenu.value === 'mode' || openMenu.value === 'filter' || openMenu.value === 'band') openMenu.value = null
})

/** The cursor of the canvas: a drag on the frequency, a click on a badge. */
const cursor = computed(() => {
  if (slider.value?.axis === 'vertical') return 'ns-resize'
  if (slider.value?.axis === 'horizontal') return 'ew-resize'
  if (slider.value !== null) return 'move'
  const part = hovered.value
  if (part === 'frequency' || part === 'mode' || part === 'filter' || part === 'band') {
    if (onTheAir.value) return 'not-allowed'
    return part === 'frequency' ? 'move' : 'pointer'
  }
  if (isControl(part) || (part === 'tx' && canTransmit.value)) return 'pointer'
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

window.addEventListener('blur', onWindowBlur)
document.addEventListener('visibilitychange', onVisibilityChange)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  endDrag()
  clearTimeout(badgeTimer)
  window.removeEventListener('blur', onWindowBlur)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  // Even a transmission that was only latched: nobody would see it any more
  transmitPointer = null
  transmitStore.stopNow()
})

watch(props, () => drawDisplay())
watch(frequency, () => drawDisplay())
watch([mode, band], () => drawDisplay())
watch([filterText, widths], () => drawDisplay())
watch([receiverControls, shownReceiverState, longPress.held], () => drawDisplay(), {deep: true})
watch([shownTransmitBadge, showTransmit, transmitControls, shownTransmitSettings], () => drawDisplay(), {deep: true})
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
    @pointerleave="onPointerLeave"
    @click="onClick"
    @contextmenu.prevent
  />
  <div
    v-if="transmitCapabilities !== null"
    class="d-sr-only"
    role="status"
  >
    {{ announcement }}
  </div>
  <FrequencySlider
    v-if="slider"
    v-bind="slider"
    :speed="sliderSpeed"
    :mode="mode"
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
    <TransmitControlMenu
      v-else-if="transmitMenu"
      v-bind="transmitMenu"
      @switch="(enabled) => transmitMenu && onTransmitSwitch(transmitMenu.control, enabled)"
      @level="(value, final) => transmitMenu && onTransmitLevel(transmitMenu.control, value, final)"
      @tune="transmitStore.tune()"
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
