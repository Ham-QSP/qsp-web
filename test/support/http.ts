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

import type {AxiosInstance, InternalAxiosRequestConfig} from 'axios'

/** Keeps the requests of an axios instance, which all get the given data back. */
export function recordRequests(instance: AxiosInstance, data: unknown = {id: 'answer'}) {
  const requests: InternalAxiosRequestConfig[] = []
  instance.defaults.adapter = async (config) => {
    requests.push(config)
    return {data, status: 200, statusText: 'OK', headers: {}, config}
  }
  /** The last request, its body read back from its JSON. */
  const last = () => {
    const request = requests.at(-1)!
    return {
      method: request.method,
      url: request.url,
      body: typeof request.data === 'string' ? JSON.parse(request.data) : request.data,
      params: request.params,
    }
  }
  return {requests, last}
}
