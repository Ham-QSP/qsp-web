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

import type {InjectionKey, Ref} from 'vue'

export type StationRole = 'OWNER' | 'TRANSMITTER' | 'MEMBER'

/** The roles to choose from, the most powerful first. */
export const ROLE_CHOICES: { title: string, value: StationRole }[] = [
  {title: 'Owner', value: 'OWNER'},
  {title: 'Transmitter', value: 'TRANSMITTER'},
  {title: 'Member', value: 'MEMBER'},
]

export function roleTitle(role: StationRole): string {
  return ROLE_CHOICES.find((choice) => choice.value === role)?.title ?? role
}

export interface Station {
  id: string
  mainQRZ: string
  description: string
  role: StationRole
}

export interface StationUpdate {
  mainQRZ: string
  description: string
}

export interface StationGrant {
  id: string
  station: string
  subject: string
  role: StationRole
}

export interface StationGrantUpdate {
  subject: string
  role: StationRole
}

/** The station of a user is named like their account: the request gives its description only. */
export interface OwnStationUpdate {
  description: string
}

export interface StationCreate extends StationUpdate {
  grants: StationGrantUpdate[]
}

export interface AgentUpdate {
  displayName: string
}

// Provided by the station layout, so its pages share the loaded station and the user's role.
export const stationKey: InjectionKey<Ref<Station | null>> = Symbol('station')

export function canManageStation(station: Station | null): boolean {
  return station?.role === 'OWNER'
}

/**
 * The stations with the role of the user on each. A server that sends no role (it is in the list only since the
 * stations of one's own) is asked through `roleOf`, for the stations that lack it.
 */
export async function withRoles(
  stations: Station[],
  roleOf: (stationId: string) => Promise<StationRole>,
): Promise<Station[]> {
  return Promise.all(stations.map(async (station) => station.role ? station : {...station, role: await roleOf(station.id)}))
}

/** A user offered as the owner of a station: the name is what the station grant holds. */
export interface OwnerChoice {
  title: string
  subtitle: string
  value: string
}

/** The users as owners to choose from, by name. */
export function ownerChoices(users: ReadonlyArray<{ username: string, email: string }>): OwnerChoice[] {
  return users
    .map((user) => ({title: user.username, subtitle: user.email, value: user.username}))
    .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()))
}

/** An owner matches what is typed when it is in its name or in its email, whatever the case. */
export function matchesOwner(query: string, choice: OwnerChoice): boolean {
  const typed = query.trim().toLowerCase()
  return typed === '' || choice.title.toLowerCase().includes(typed) || choice.subtitle.toLowerCase().includes(typed)
}

/** A station of the user: one they own. A station the server gives no role for does not count. */
export function hasOwnStation(stations: readonly Station[]): boolean {
  return stations.some((station) => station.role === 'OWNER')
}

const MAX_QRZ_LENGTH = 20
const QRZ_FORMAT = /^[A-Z0-9_]+$/

/** The main QRZ the server accepts: capital letters, digits and underscores, up to 20 characters. */
export function isValidQrz(value: string): boolean {
  return value.length >= 1 && value.length <= MAX_QRZ_LENGTH && QRZ_FORMAT.test(value)
}

/** The main QRZ proposed for a user: their name in capitals, with the characters the server refuses replaced. */
export function defaultQrz(username: string): string {
  return username.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, MAX_QRZ_LENGTH)
}

/**
 * The page of a station created is opened only for its owner: an administrator who created it for someone else has
 * no access to it, and would land on an error.
 */
export function opensCreatedStation(owner: string, username: string): boolean {
  return owner.trim() !== '' && owner.trim() === username
}

export function stationErrorText(error: unknown): string {
  const response = (error as { response?: { status?: number, data?: { message?: string, detail?: string } } }).response
  if (response?.status === 403) return 'You are not allowed to access this station'
  if (response?.status === 404) return 'Station not found'
  return response?.data?.detail ?? response?.data?.message ?? 'Request failed'
}
