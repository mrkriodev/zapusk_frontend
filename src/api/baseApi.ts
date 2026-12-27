import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { authStore, getAuthToken } from "../auth/authStore";
import { gateFromError } from "../access/gate";
import { authHeaders } from "./authHeaders";
import { noteServerDate } from "./serverClock";

export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "https://zapusk.io/api";

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,

  // Отпечаток браузера, токен устройства гостя (T132), язык интерфейса (на нём сервер называет параметры
  // и единицы в ответах диалога) и токен аккаунта — те же заголовки, что у прямых fetch.
  prepareHeaders: async (headers) => {
    for (const [name, value] of Object.entries(await authHeaders())) headers.set(name, value);
    return headers;
  },
});

// Истёкший или отозванный токен: выходим из аккаунта и просим войти снова.
const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const sentToken = getAuthToken();
  const result = await rawBaseQuery(args, api, extra);
  noteServerDate(result.meta?.response?.headers.get("date"));
  if (result.error?.status === 401 && sentToken && getAuthToken() === sentToken) {
    authStore.signOut();
    authStore.openDialog("login");
    api.dispatch(baseApi.util.resetApiState());
  }
  // T180: гость пытается что-то создать (401 auth_required) — окно «Зарегистрируйтесь или войдите».
  // На чтение (списки гостя) окно не всплывает: смотреть сайт можно без аккаунта.
  if (result.error?.status === 401 && !sentToken) {
    if (api.type === "mutation" && gateFromError(result.error)?.code === "auth_required" && !getAuthToken()) authStore.openDialog("register", "create");
    return result;
  }
  // Legal v2: принятые редакции документов устарели — окно повторного принятия поверх приложения
  if (result.error?.status === 403 && sentToken && (result.error.data as { detail?: { code?: string } } | undefined)?.detail?.code === "legal_reaccept_required") {
    authStore.requireReaccept();
    return result;
  }
  // T132: пробный лимит гостя, генерация без регистрации, функция платного тарифа — экран-ограничение.
  // Диалог (chat) показывает такое ограничение в ленте сам.
  const gate = result.error && api.type === "mutation" && api.endpoint !== "chat" ? gateFromError(result.error) : null;
  if (gate) authStore.showGate(gate);
  return result;
};

export const baseApi = createApi({
  reducerPath: "api",

  baseQuery,

  tagTypes: ["Capabilities", "Projects", "Conversations", "Messages", "Jobs", "Cad", "Fem", "Ideas", "Me", "Listings", "Notifications", "Modelplace", "PurchaseRequests", "FactoryOrgs", "FactoryOrg", "FactoryCaps", "Settings", "Usage", "UserFiles", "Team", "Subscription", "Refunds", "Credits", "FabAgent", "FabSources", "FabFacts", "FabActions"],

  endpoints: () => ({}),
});
