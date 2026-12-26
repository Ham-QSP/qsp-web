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
import {usePreferencesStore} from '@/stores/preferences'

/**
 * Shows the level of the chosen microphone so it can be checked before transmitting. The sound is only
 * measured: it is never played and never sent anywhere.
 */
const preferencesStore = usePreferencesStore()

const LEVEL_INTERVAL_MS = 50
// A voice rarely goes above this RMS: it fills the bar.
const FULL_SCALE_RMS = 0.5

const running = ref(false)
const level = ref(0)
const error = ref('')

let stream: MediaStream | undefined
let context: AudioContext | undefined
let timer: ReturnType<typeof setInterval> | undefined
// Bumped on each start and stop: an answer of getUserMedia that is not the latest one is dropped.
let generation = 0

function stop() {
  generation++
  if (timer !== undefined) clearInterval(timer)
  timer = undefined
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
  void context?.close().catch(() => {})
  context = undefined
  running.value = false
  level.value = 0
}

function failureMessage(e: unknown): string {
  const name = e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone access was refused.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found.'
  return 'The microphone could not be opened.'
}

async function start() {
  stop()
  error.value = ''
  const mine = generation
  running.value = true
  let opened: MediaStream
  try {
    opened = await navigator.mediaDevices.getUserMedia({audio: preferencesStore.microphoneConstraints()})
  } catch (e) {
    if (mine !== generation) return
    console.warn('Microphone test could not start', e)
    error.value = failureMessage(e)
    running.value = false
    return
  }
  if (mine !== generation) {
    opened.getTracks().forEach(track => track.stop())
    return
  }
  stream = opened
  try {
    const audioContext = new AudioContext()
    context = audioContext
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 1024
    audioContext.createMediaStreamSource(opened).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      level.value = Math.min(100, Math.round(rms / FULL_SCALE_RMS * 100))
    }, LEVEL_INTERVAL_MS)
  } catch (e) {
    console.warn('Microphone test could not measure the level', e)
    stop()
    error.value = 'The microphone could not be opened.'
  }
}

function toggle() {
  if (running.value) stop()
  else void start()
}

// The test follows the microphone in use: it never keeps measuring one that is no longer chosen.
watch(() => preferencesStore.activeInputId, () => {
  if (running.value) void start()
})

onBeforeUnmount(stop)
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-3 mb-4">
    <v-btn
      variant="outlined"
      @click="toggle"
    >
      {{ running ? 'Stop test' : 'Test microphone' }}
    </v-btn>
    <v-progress-linear
      v-if="running"
      class="microphone-level flex-grow-1"
      style="min-width: 8rem"
      aria-label="Microphone level"
      :model-value="level"
      height="10"
      rounded
    />
    <div
      v-if="error"
      class="w-100 text-error"
      role="alert"
    >
      {{ error }}
    </div>
  </div>
</template>
