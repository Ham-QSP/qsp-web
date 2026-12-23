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
import axios from "axios";
import {useAxiosStore} from "@/stores/Axios";
import {useAgentConnectionStore} from "@/stores/AgentConnection";
import {useAuthentStore} from "@/stores/authent";
import {withRoles} from "@/components/settings/station/Station";
import type {
  AgentUpdate,
  OwnStationUpdate,
  Station,
  StationCreate,
  StationGrant,
  StationGrantUpdate,
  StationRole,
  StationUpdate
} from "@/components/settings/station/Station";
import type {Invitation, InvitationCreate, InvitationDetail, InvitationLimits, InvitationPreview} from "@/components/settings/station/Invitation";
import type {AgentDetail} from "@/components/agent/Agent";

export const useStationsStore = defineStore('stations', {
  state: () => {
    return {axiosStore: useAxiosStore(), agentConnectionStore: useAgentConnectionStore(), authentStore: useAuthentStore()}
  },
  actions: {
    async getStations(): Promise<Station[]> {
      return this.axiosStore.axios
        .get<Station[]>(this.agentConnectionStore.signalingUrl("/station"))
        // A server that does not send the role in the list is asked for it, station by station
        .then((response) => withRoles(response.data, (id) => this.getCurrentUserRole(id)));
    },
    async getStation(id: string): Promise<Station> {
      const station = await this.axiosStore.axios
        .get<Station>(this.agentConnectionStore.signalingUrl(`/station/${id}`))
        .then((response) => response.data);
      if (!station.role) station.role = await this.getCurrentUserRole(id);
      return station;
    },
    // Fallback while the server does not send the role with the station: read it from the grants.
    async getCurrentUserRole(stationId: string): Promise<StationRole> {
      try {
        const grants = await this.getStationGrants(stationId);
        return grants.find((grant) => grant.subject === this.authentStore.account?.name)?.role ?? 'MEMBER';
      } catch {
        return 'MEMBER';
      }
    },
    async createStation(request: StationCreate): Promise<Station> {
      return this.axiosStore.axios
        .post<Station>(this.agentConnectionStore.signalingUrl("/station"), request)
        .then((response) => response.data);
    },
    // The user takes the station named like their account: it is created, or they become its owner when it exists.
    async takeOwnStation(request: OwnStationUpdate): Promise<Station> {
      return this.axiosStore.axios
        .post<Station>(this.agentConnectionStore.signalingUrl("/station/@me"), request)
        .then((response) => response.data);
    },
    async updateStation(id: string, request: StationUpdate): Promise<Station> {
      return this.axiosStore.axios
        .put<Station>(this.agentConnectionStore.signalingUrl(`/station/${id}`), request)
        .then((response) => response.data);
    },
    async getStationGrants(stationId: string): Promise<StationGrant[]> {
      return this.axiosStore.axios
        .get<StationGrant[]>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/grant`))
        .then((response) => response.data);
    },
    async createStationGrant(stationId: string, request: StationGrantUpdate): Promise<StationGrant> {
      return this.axiosStore.axios
        .post<StationGrant>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/grant`), request)
        .then((response) => response.data);
    },
    async updateStationGrant(stationId: string, grantId: string, request: StationGrantUpdate): Promise<StationGrant> {
      return this.axiosStore.axios
        .put<StationGrant>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/grant/${grantId}`), request)
        .then((response) => response.data);
    },
    async deleteStationGrant(stationId: string, grantId: string): Promise<void> {
      await this.axiosStore.axios
        .delete(this.agentConnectionStore.signalingUrl(`/station/${stationId}/grant/${grantId}`));
    },
    async getStationAgents(stationId: string): Promise<AgentDetail[]> {
      return this.axiosStore.axios
        .get<AgentDetail[]>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/agent`))
        .then((response) => response.data);
    },
    async createStationAgent(stationId: string, request: AgentUpdate): Promise<AgentDetail> {
      return this.axiosStore.axios
        .post<AgentDetail>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/agent`), request)
        .then((response) => response.data);
    },
    async updateStationAgent(stationId: string, agentId: string, request: AgentUpdate): Promise<AgentDetail> {
      return this.axiosStore.axios
        .put<AgentDetail>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/agent/${agentId}`), request)
        .then((response) => response.data);
    },
    async generateStationAgentSecret(stationId: string, agentId: string): Promise<AgentDetail> {
      return this.axiosStore.axios
        .get<AgentDetail>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/agent/${agentId}/generate-secret`))
        .then((response) => response.data);
    },
    async deleteStationAgent(stationId: string, agentId: string): Promise<void> {
      await this.axiosStore.axios
        .delete(this.agentConnectionStore.signalingUrl(`/station/${stationId}/agent/${agentId}`));
    },
    async getInvitationLimits(stationId: string): Promise<InvitationLimits> {
      return this.axiosStore.axios
        .get<InvitationLimits>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/invitation/limits`))
        .then((response) => response.data);
    },
    async getInvitations(stationId: string): Promise<Invitation[]> {
      return this.axiosStore.axios
        .get<Invitation[]>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/invitation`))
        .then((response) => response.data);
    },
    async createInvitation(stationId: string, request: InvitationCreate): Promise<Invitation> {
      return this.axiosStore.axios
        .post<Invitation>(this.agentConnectionStore.signalingUrl(`/station/${stationId}/invitation`), request)
        .then((response) => response.data);
    },
    async revokeInvitation(stationId: string, invitationId: string): Promise<void> {
      await this.axiosStore.axios
        .delete(this.agentConnectionStore.signalingUrl(`/station/${stationId}/invitation/${invitationId}`));
    },
    /** Before sign in: no token, so no interceptor (the shared instance would ask for a login). */
    async previewInvitation(code: string): Promise<InvitationPreview> {
      return axios
        .post<InvitationPreview>(this.agentConnectionStore.signalingUrl('/invitation/preview'), {code})
        .then((response) => response.data);
    },
    async lookupInvitation(code: string): Promise<InvitationDetail> {
      return this.axiosStore.axios
        .post<InvitationDetail>(this.agentConnectionStore.signalingUrl('/invitation/lookup'), {code})
        .then((response) => response.data);
    },
    async acceptInvitation(code: string): Promise<Station> {
      return this.axiosStore.axios
        .post<Station>(this.agentConnectionStore.signalingUrl('/invitation/accept'), {code})
        .then((response) => response.data);
    },
    async declineInvitation(code: string): Promise<void> {
      await this.axiosStore.axios
        .post(this.agentConnectionStore.signalingUrl('/invitation/decline'), {code});
    },
    async getPendingInvitations(): Promise<InvitationDetail[]> {
      return this.axiosStore.axios
        .get<InvitationDetail[]>(this.agentConnectionStore.signalingUrl('/invitation/@me'))
        .then((response) => response.data);
    },
    async acceptPending(id: string): Promise<Station> {
      return this.axiosStore.axios
        .post<Station>(this.agentConnectionStore.signalingUrl(`/invitation/${id}/accept`))
        .then((response) => response.data);
    },
    async declinePending(id: string): Promise<void> {
      await this.axiosStore.axios
        .post(this.agentConnectionStore.signalingUrl(`/invitation/${id}/decline`));
    },
  },
})
