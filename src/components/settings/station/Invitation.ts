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

import type {StationRole} from './Station'

export type InvitationKind = 'EMAIL' | 'LINK'

/** An invitation the server still accepts. The `url` is only for a LINK. */
export interface Invitation {
  id: string
  kind: InvitationKind
  role: StationRole
  callsign?: string
  email?: string
  maxUses: number
  uses: number
  createdBy: string
  createdAt: string
  expiresAt: string
  url?: string
}

/** What anyone holding the code sees before signing in. */
export interface InvitationPreview {
  stationQrz: string
  createdBy: string
}

/** What a signed in user sees of the invitation addressed to them. */
export interface InvitationDetail {
  id: string
  kind: InvitationKind
  role: StationRole
  stationQrz: string
  stationDescription: string
  createdBy: string
  expiresAt: string
  /** The role the user already has on the station, if any. */
  currentRole?: StationRole | null
}

/** The limits of the server, as ISO-8601 durations (e.g. PT720H). */
export interface InvitationLimits {
  maxValidity: string
  maxUses: number
  emailValidity: string
}

export type InvitationCreate =
  | { kind: 'LINK', validity: string, maxUses: number, role: StationRole }
  | { kind: 'EMAIL', callsign: string, email: string, role: StationRole }

/** What the wizard collects. The validity of a link is in days. */
export interface InvitationForm {
  kind: InvitationKind
  callsign: string
  email: string
  role: StationRole
  days: number
  maxUses: number
}

const EMAIL = /^\S+@\S+\.\S+$/

/** A duration sent by the server, in hours: ISO-8601 `PnDTnHnMnS`, or a number of seconds. */
export function durationHours(duration: string | number): number {
  if (typeof duration === 'number') return duration / 3600
  const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(duration)
  if (match === null) return Number.NaN
  const [days, hours, minutes, seconds] = [1, 2, 3, 4].map((i) => Number(match[i] ?? 0))
  return days! * 24 + hours! + minutes! / 60 + seconds! / 3600
}

export function emptyInvitationForm(kind: InvitationKind): InvitationForm {
  return {kind, callsign: '', email: '', role: 'MEMBER', days: 7, maxUses: kind === 'LINK' ? 5 : 1}
}

/** The first problem of the form, or null when it can be sent. */
export function validateInvitationForm(form: InvitationForm, limits: InvitationLimits): string | null {
  if (form.kind === 'EMAIL') {
    if (form.callsign.trim() === '') return 'The callsign is required'
    if (!EMAIL.test(form.email.trim())) return 'Invalid email'
    return null
  }
  const maxDays = durationHours(limits.maxValidity) / 24
  if (!Number.isInteger(form.days) || form.days < 1 || form.days > maxDays) {
    return `The validity is from 1 to ${Math.floor(maxDays)} days`
  }
  if (!Number.isInteger(form.maxUses) || form.maxUses < 1 || form.maxUses > limits.maxUses) {
    return `The number of users is from 1 to ${limits.maxUses}`
  }
  return null
}

export function invitationCreateBody(form: InvitationForm): InvitationCreate {
  if (form.kind === 'EMAIL') {
    return {kind: 'EMAIL', callsign: form.callsign.trim(), email: form.email.trim(), role: form.role}
  }
  return {kind: 'LINK', validity: `PT${form.days * 24}H`, maxUses: form.maxUses, role: form.role}
}

export function invitationSummary(invitation: Invitation): string {
  if (invitation.kind === 'EMAIL') return invitation.callsign ?? invitation.email ?? ''
  return `${invitation.uses} / ${invitation.maxUses} used`
}

/** One line for an invitation waiting for the user: « F4XYZ as Member, from F4ABC ». */
export function pendingLabel(invitation: InvitationDetail): string {
  const role = invitation.role === 'OWNER' ? 'Owner' : 'Member'
  return `${invitation.stationQrz} as ${role}, from ${invitation.createdBy}`
}
