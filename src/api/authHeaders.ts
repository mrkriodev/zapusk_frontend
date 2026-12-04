import { getAuthToken } from "../auth/authStore";
import { tokenStorage } from "../store/tokenStore";
import { getLang } from "../i18n/i18n";

/** T132: подписанный токен устройства гостя из GET /trial — заголовок X-Device-Token во всех запросах
 * (обязательно на /auth/login и /auth/register: по нему сервер переносит историю пробных диалогов) */
export const DEVICE_TOKEN_KEY = "zapusk.deviceToken";

/** Заголовки для прямых fetch: отпечаток браузера, язык интерфейса и, если выполнен вход, токен аккаунта */
export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "X-User-Id": await tokenStorage.getToken(), "Accept-Language": getLang() };
  const device = localStorage.getItem(DEVICE_TOKEN_KEY);
  if (device) headers["X-Device-Token"] = device;
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
