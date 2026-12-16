import { baseApi } from "../baseApi";
import type { AccountUser } from "../../auth/authStore";

// Регистрация и вход по почте и паролю (backend: /auth/*, /users/me).
/** Какие редакции документов принял пользователь при регистрации (см. src/constants/legal.ts) */
/** lang — язык интерфейса, на котором приняты документы (ru | en | zh) */
export type LegalAcceptance = { terms_version: string; pdn_consent_version: string; lang?: string };
export type RegisterRequest = { email: string; password: string; name?: string; legal_acceptance?: LegalAcceptance };

/** Повторное принятие новых редакций (legal_reaccept_required): сервер требует только типы из legal_reaccept —
 *  при ["terms_bundle"] достаточно terms_version; pdn_consent_version сверх этого — повторное согласие на ПДн */
export type LegalReacceptRequest = { terms_version?: string; pdn_consent_version?: string; lang?: string };

export type AuthResponse = { token: string; expires_at: string; user: AccountUser; claimed_conversations: number };

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    register: builder.mutation<AuthResponse, RegisterRequest>({
      query: (body) => ({ url: "/auth/register", method: "POST", body }),
    }),
    login: builder.mutation<AuthResponse, { email: string; password: string }>({
      query: (body) => ({ url: "/auth/login", method: "POST", body }),
    }),
    logout: builder.mutation<void, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
    }),
    getMe: builder.query<AccountUser, void>({
      query: () => "/users/me",
      providesTags: ["Me"],
    }),
    acceptLegal: builder.mutation<AccountUser, LegalReacceptRequest>({
      query: (body) => ({ url: "/users/me/legal-acceptance", method: "POST", body }),
      invalidatesTags: ["Me"],
    }),
    updateMe: builder.mutation<AccountUser, { name?: string; email?: string }>({
      query: (body) => ({ url: "/users/me", method: "PATCH", body }),
      invalidatesTags: ["Me"],
    }),
  }),
});

export const { useRegisterMutation, useLoginMutation, useLogoutMutation, useGetMeQuery, useUpdateMeMutation, useAcceptLegalMutation } = authApi;
