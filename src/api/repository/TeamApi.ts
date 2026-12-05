import { baseApi } from "../baseApi";

// Тарифы v2 (backend PR #131): команда тарифа «Бюро». Только аккаунт (Bearer).
// GET /account/team (404 team_not_found — не в команде), POST /account/team/members {email}, DELETE /account/team/members/{user_id}.

export type TeamMember = { user_id: string; email: string; role: "owner" | "member"; added_at: string | null };

export type TeamSeatLimits = { generations?: number | null; llm_tokens?: number | null };

export type Team = {
  id: string;
  plan: string;
  seats: number;
  seats_used: number;
  owner_user_id: string;
  is_owner: boolean;
  /** Лимиты тарифа на каждое место (plan.limits): null — без лимита. Пустой объект — тариф не найден */
  limits_per_seat?: TeamSeatLimits | null;
  priority_queue?: boolean;
  shared_files?: boolean;
  /** Общие «Мои файлы» команды уже работают; пока false — придут отдельным PR бэкенда */
  shared_files_available?: boolean;
  members: TeamMember[];
};

const teamApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getTeam: builder.query<Team, void>({
      query: () => "/account/team",
      providesTags: ["Team"],
    }),
    addTeamMember: builder.mutation<Team, string>({
      query: (email) => ({ url: "/account/team/members", method: "POST", body: { email } }),
      invalidatesTags: ["Team"],
    }),
    removeTeamMember: builder.mutation<Team, string>({
      query: (userId) => ({ url: `/account/team/members/${encodeURIComponent(userId)}`, method: "DELETE" }),
      invalidatesTags: ["Team"],
    }),
  }),
});

export const { useGetTeamQuery, useAddTeamMemberMutation, useRemoveTeamMemberMutation } = teamApi;
