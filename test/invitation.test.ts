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
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
  durationHours,
  invitationCreateBody,
  invitationSummary,
  pendingLabel,
  validateInvitationForm,
  type Invitation,
  type InvitationDetail,
  type InvitationForm,
  type InvitationLimits,
} from '../src/components/settings/station/Invitation.ts'

const limits: InvitationLimits = {maxValidity: 'PT720H', maxUses: 10, emailValidity: 'PT168H'}

function email(patch: Partial<InvitationForm> = {}): InvitationForm {
  return {kind: 'EMAIL', callsign: 'F4XYZ', email: 'xavier@example.org', role: 'MEMBER', days: 7, maxUses: 1, ...patch}
}

function link(patch: Partial<InvitationForm> = {}): InvitationForm {
  return {kind: 'LINK', callsign: '', email: '', role: 'MEMBER', days: 7, maxUses: 5, ...patch}
}

test('a correct form is accepted', () => {
  assert.equal(validateInvitationForm(email(), limits), null)
  assert.equal(validateInvitationForm(link(), limits), null)
  assert.equal(validateInvitationForm(link({days: 30, maxUses: 10}), limits), null)
})

test('an email invitation needs a callsign and a valid email', () => {
  assert.notEqual(validateInvitationForm(email({callsign: ' '}), limits), null)
  for (const bad of ['', 'xavier', 'xavier@example', 'a b@example.org']) {
    assert.notEqual(validateInvitationForm(email({email: bad}), limits), null, bad)
  }
})

test('a link validity is within the limit given by the server', () => {
  assert.notEqual(validateInvitationForm(link({days: 31}), limits), null)
  assert.notEqual(validateInvitationForm(link({days: 0}), limits), null)
  assert.notEqual(validateInvitationForm(link({days: 1.5}), limits), null)
})

test('a link number of users is from 1 to the limit', () => {
  assert.notEqual(validateInvitationForm(link({maxUses: 0}), limits), null)
  assert.notEqual(validateInvitationForm(link({maxUses: 11}), limits), null)
  assert.notEqual(validateInvitationForm(link({maxUses: 2.5}), limits), null)
})

test('the durations of the server are read in hours', () => {
  assert.equal(durationHours('PT720H'), 720)
  assert.equal(durationHours('P30D'), 720)
  assert.equal(durationHours('P7DT12H'), 180)
  assert.equal(durationHours('PT90M'), 1.5)
})

test('the request of a link gives the validity in hours, the one of an email gives the recipient', () => {
  assert.deepEqual(invitationCreateBody(link({days: 7, role: 'OWNER'})), {kind: 'LINK', validity: 'PT168H', maxUses: 5, role: 'OWNER'})
  assert.deepEqual(invitationCreateBody(email({callsign: ' F4XYZ ', email: ' xavier@example.org '})), {
    kind: 'EMAIL', callsign: 'F4XYZ', email: 'xavier@example.org', role: 'MEMBER',
  })
})

function invitation(patch: Partial<Invitation>): Invitation {
  return {
    id: 'a', kind: 'LINK', role: 'MEMBER', maxUses: 5, uses: 2, createdBy: 'f1abc',
    createdAt: '2026-12-22T10:00:00Z', expiresAt: '2026-12-29T10:00:00Z', ...patch,
  }
}

test('an invitation is summed up by its recipient or by its uses', () => {
  assert.equal(invitationSummary(invitation({kind: 'EMAIL', callsign: 'F4XYZ', email: 'x@example.org', maxUses: 1, uses: 0})), 'F4XYZ')
  assert.equal(invitationSummary(invitation({})), '2 / 5 used')
})

const pending: InvitationDetail = {
  id: 'i1', kind: 'EMAIL', role: 'MEMBER', stationQrz: 'F4XYZ', stationDescription: '', createdBy: 'F4ABC', expiresAt: '2027-01-01T00:00:00Z',
}

test('a pending invitation is labelled with the station, the role and the sender', () => {
  assert.equal(pendingLabel(pending), 'F4XYZ as Member, from F4ABC')
  assert.equal(pendingLabel({...pending, role: 'OWNER'}), 'F4XYZ as Owner, from F4ABC')
})
