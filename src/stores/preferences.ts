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
  DEFAULT_DEVICE_ID,
  type KnownDevice,
  MIC_GAIN_MAX_DB,
  MIC_GAIN_MIN_DB,
  mergeKnownDevices,
  parseStoredPreferences,
  pickDevice,
  presentDevices,
  recordChoice,
} from '@/preferences/audioDeviceChoice'

const STORAGE_KEY = 'qsp:preferences'

type SinkCapableElement = HTMLMediaElement & { setSinkId(sinkId: string): Promise<void> }

let deviceChangeRegistered = false
// Bumped on each enumeration; a result older than the latest call is dropped.
let refreshGeneration = 0

export const usePreferencesStore = defineStore('preferences', {
  state: () => ({
    knownOutputs: [] as KnownDevice[],
    outputHistory: [] as string[],
    presentOutputs: [] as KnownDevice[],
    activeOutputId: DEFAULT_DEVICE_ID,
    knownInputs: [] as KnownDevice[],
    inputHistory: [] as string[],
    presentInputs: [] as KnownDevice[],
    activeInputId: DEFAULT_DEVICE_ID,
    // Gain applied by QSP to the voice before it is sent, in dB.
    micGainDb: 0,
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
        this.knownInputs = stored.knownInputs
        this.inputHistory = stored.inputHistory
        this.micGainDb = stored.micGainDb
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
          knownInputs: this.knownInputs,
          inputHistory: this.inputHistory,
          micGainDb: this.micGainDb,
        }))
      } catch (e) {
        console.warn('Preferences could not be saved', e)
      }
    },
    recompute() {
      this.activeOutputId = pickDevice(this.outputHistory, this.presentOutputs.map(o => o.deviceId), this.failedOutputIds)
      this.activeInputId = pickDevice(this.inputHistory, this.presentInputs.map(i => i.deviceId))
    },
    async refreshDevices(): Promise<void> {
      if (!navigator.mediaDevices) return
      try {
        const generation = ++refreshGeneration
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (generation !== refreshGeneration) return
        this.presentOutputs = presentDevices(devices, 'audiooutput')
        this.presentInputs = presentDevices(devices, 'audioinput')
        this.labelsAvailable = [...this.presentOutputs, ...this.presentInputs].some(d => d.label !== '')
        this.knownOutputs = mergeKnownDevices(this.knownOutputs, this.presentOutputs)
        this.knownInputs = mergeKnownDevices(this.knownInputs, this.presentInputs)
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
    async chooseInput(deviceId: string): Promise<void> {
      this.inputHistory = recordChoice(this.inputHistory, deviceId)
      this.save()
      this.recompute()
    },
    setMicGain(db: number): void {
      this.micGainDb = Number.isNaN(db) ? 0 : Math.min(MIC_GAIN_MAX_DB, Math.max(MIC_GAIN_MIN_DB, db))
      this.save()
    },
    /**
     * Constraints to open the microphone with. The voice goes to a radio: no processing that would
     * shape it. The id is the one picked among the present microphones, so an absent choice falls
     * back to the next one of the history, then to the system default, which names no device.
     */
    microphoneConstraints(): MediaTrackConstraints {
      const constraints: MediaTrackConstraints = {echoCancellation: false, noiseSuppression: false, autoGainControl: false}
      if (this.activeInputId !== DEFAULT_DEVICE_ID) constraints.deviceId = {exact: this.activeInputId}
      return constraints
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
          await el.setSinkId(DEFAULT_DEVICE_ID)
        } catch (e2) {
          console.warn('Default audio output could not be used', e2)
        }
        // The dropdown must show the output in use. The failed id is remembered and skipped by the
        // pick until the next devicechange or user choice, so the refresh below cannot loop on it.
        if (outputId !== DEFAULT_DEVICE_ID && this.activeOutputId === outputId) {
          this.failedOutputIds = [...this.failedOutputIds, outputId]
          this.activeOutputId = DEFAULT_DEVICE_ID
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
