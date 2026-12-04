import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { tokenStorage } from "../store/tokenStore";
import { authStore, getAuthToken } from "../auth/authStore";
import { getLang } from "../i18n/i18n";

export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "https://zapusk.io/api";

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,

  prepareHeaders: async (headers) => {
    const token = await tokenStorage.getToken();

    headers.set("X-User-Id", token);
    // Язык интерфейса: на нём сервер называет параметры и единицы в ответах диалога.
    headers.set("Accept-Language", getLang());

    const authToken = getAuthToken();
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);

    return headers;
  },
});

// Истёкший или отозванный токен: выходим из аккаунта и просим войти снова.
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const sentToken = getAuthToken();
  const result = await rawBaseQuery(args, api, extra);
  if (result.error?.status === 401 && sentToken && getAuthToken() === sentToken) {
    authStore.signOut();
    authStore.openDialog("login");
    api.dispatch(baseApi.util.resetApiState());
  }
  return result;
};

export const baseApi = createApi({
  reducerPath: "api",

  baseQuery,

  tagTypes: ["Conversations", "Messages", "Jobs", "Cad", "Fem", "Ideas", "Me", "Listings", "Notifications", "Modelplace", "PurchaseRequests", "FactoryOrgs", "FactoryOrg", "FactoryCaps", "Settings", "Usage"],

  endpoints: () => ({}),
});
