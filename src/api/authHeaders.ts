import { getAuthToken } from "../auth/authStore";
import { tokenStorage } from "../store/tokenStore";
import { getLang } from "../i18n/i18n";

/** Заголовки для прямых fetch: отпечаток браузера, язык интерфейса и, если выполнен вход, токен аккаунта */
export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "X-User-Id": await tokenStorage.getToken(), "Accept-Language": getLang() };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
