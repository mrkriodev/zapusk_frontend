import { baseApi } from "../baseApi";
import type { AccountUser } from "../../auth/authStore";

// Регистрация и вход по почте и паролю (backend: /auth/*, /users/me).
export type AuthResponse = { token: string; expires_at: string; user: AccountUser; claimed_conversations: number };

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    register: builder.mutation<AuthResponse, { email: string; password: string; name?: string }>({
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
    updateMe: builder.mutation<AccountUser, { name?: string; email?: string }>({
      query: (body) => ({ url: "/users/me", method: "PATCH", body }),
      invalidatesTags: ["Me"],
    }),
  }),
});

export const { useRegisterMutation, useLoginMutation, useLogoutMutation, useGetMeQuery, useUpdateMeMutation } = authApi;
