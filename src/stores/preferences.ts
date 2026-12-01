/*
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
 */

import {defineStore} from 'pinia'
import {
  DEFAULT_OUTPUT_ID,
  type KnownOutput,
  mergeKnownOutputs,
  parseStoredPreferences,
  pickOutput,
  presentOutputs,
  recordChoice,
} from '@/preferences/audioOutputChoice'

const STORAGE_KEY = 'qsp:preferences'

type SinkCapableElement = HTMLMediaElement & { setSinkId(sinkId: string): Promise<void> }

let deviceChangeRegistered = false
// Bumped on each enumeration; a result older than the latest call is dropped.
let refreshGeneration = 0

export const usePreferencesStore = defineStore('preferences', {
  state: () => ({
    knownOutputs: [] as KnownOutput[],
    outputHistory: [] as string[],
    presentOutputs: [] as KnownOutput[],
    activeOutputId: DEFAULT_OUTPUT_ID,
    labelsAvailable: false,
    permissionDenied: false,
    // Outputs that failed in setSinkId: skipped by the pick until the next devicechange or user choice.
    failedOutputIds: [] as string[],
    sinkSupported: typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype,
  }),
  actions: {
    async start(): Promise<void> {
      if (deviceChangeRegistered || !navigator.mediaDevices) return
      deviceChangeRegistered = true
      try {
        const stored = parseStoredPreferences(localStorage.getItem(STORAGE_KEY))
        this.knownOutputs = stored.knownOutputs
        this.outputHistory = stored.outputHistory
      } catch (e) {
        console.warn('Preferences could not be read', e)
      }
      navigator.mediaDevices.addEventListener('devicechange', () => {
        this.failedOutputIds = []
        void this.refreshDevices()
      })
      await this.refreshDevices()
    },
    save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          version: 1,
          knownOutputs: this.knownOutputs,
          outputHistory: this.outputHistory,
        }))
      } catch (e) {
        console.warn('Preferences could not be saved', e)
      }
    },
    recompute() {
      this.activeOutputId = pickOutput(this.outputHistory, this.presentOutputs.map(o => o.deviceId), this.failedOutputIds)
    },
    async refreshDevices(): Promise<void> {
      if (!navigator.mediaDevices) return
      try {
        const generation = ++refreshGeneration
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (generation !== refreshGeneration) return
        this.presentOutputs = presentOutputs(devices)
        this.labelsAvailable = this.presentOutputs.some(o => o.label !== '')
        this.knownOutputs = mergeKnownOutputs(this.knownOutputs, this.presentOutputs)
        this.save()
        this.recompute()
        await this.applyToAll()
      } catch (e) {
        console.warn('Audio devices could not be listed', e)
      }
    },
    async chooseOutput(deviceId: string): Promise<void> {
      this.failedOutputIds = []
      this.outputHistory = recordChoice(this.outputHistory, deviceId)
      this.save()
      this.recompute()
      await this.applyToAll()
    },
    async requestDevicePermission(): Promise<void> {
      if (!navigator.mediaDevices) return
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: true})
        stream.getTracks().forEach(track => track.stop())
        this.permissionDenied = false
      } catch (e) {
        this.permissionDenied = true
        console.warn('Microphone permission was not granted', e)
        return
      }
      await this.refreshDevices()
    },
    async applyOutput(element: HTMLMediaElement): Promise<void> {
      if (!this.sinkSupported) return
      const el = element as SinkCapableElement
      const outputId = this.activeOutputId
      try {
        await el.setSinkId(outputId)
      } catch (e) {
        console.warn('Audio output ' + outputId + ' could not be used, falling back to the default', e)
        try {
          await el.setSinkId(DEFAULT_OUTPUT_ID)
        } catch (e2) {
          console.warn('Default audio output could not be used', e2)
        }
        // The dropdown must show the output in use. The failed id is remembered and skipped by the
        // pick until the next devicechange or user choice, so the refresh below cannot loop on it.
        if (outputId !== DEFAULT_OUTPUT_ID && this.activeOutputId === outputId) {
          this.failedOutputIds = [...this.failedOutputIds, outputId]
          this.activeOutputId = DEFAULT_OUTPUT_ID
          void this.refreshDevices()
        }
      }
    },
    async applyToAll(): Promise<void> {
      const elements = document.querySelectorAll<HTMLAudioElement>('#remoteTracks audio')
      await Promise.all(Array.from(elements, el => this.applyOutput(el)))
    },
  },
})
