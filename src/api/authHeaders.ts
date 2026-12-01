import { getAuthToken } from "../auth/authStore";
import { tokenStorage } from "../store/tokenStore";

/** Заголовки для прямых fetch: отпечаток браузера и, если выполнен вход, токен аккаунта */
export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "X-User-Id": await tokenStorage.getToken() };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
