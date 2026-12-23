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

/** A token whose claims can be read; its signature is not, the client does not check it. */
export function jwt(claims: object): string {
  return `header.${btoa(JSON.stringify(claims))}.signature`
}

/** The answer of the token endpoint. The claims replace the default ones when given. */
export function tokenResponse(claims: object = {}, patch: object = {}) {
  return {
    access_token: jwt({sub: 'F4XYZ', exp: Math.floor(Date.now() / 1000) + 3600, roles: ['ROLE_ADMIN'], ...claims}),
    refresh_token: 'refresh-1',
    id_token: 'id-1',
    scope: 'openid',
    token_type: 'Bearer',
    expires_in: '3600',
    ...patch,
  }
}
