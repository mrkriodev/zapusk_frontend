import { authStore, getAuthToken, INTENT_KEY as KEY } from "./authStore";

// T180. Без аккаунта объекты не создаются: генерация и модели в Лаборатории и Студии, «Мои файлы», Моделплейс,
// Фабрика, идея в «Лампочке». Гость видит окно «Зарегистрируйтесь или войдите»; действие и введённые данные
// лежат в sessionStorage, после входа он возвращается на ту же страницу и компонент продолжает действие сам.
// landing — старое «Попробовать бесплатно» (до 09.12); lab_new — «Опишите деталь» на лендинге: после входа Лаборатория
// создаёт новый объект и подставляет текст (data — строка, может быть пустой)
export type IntentKind = "landing" | "lab_create" | "lab_prompt" | "lab_new" | "studio" | "files" | "publish" | "factory" | "purchase" | "idea" | "profile" | "chat_attach";
export type AuthIntent = { kind: IntentKind; path: string; data?: unknown; at: number; back?: boolean };

const TTL = 60 * 60 * 1000;

export function peekIntent(kind?: IntentKind): AuthIntent | null {
  try {
    const it = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as AuthIntent | null;
    if (!it || Date.now() - it.at > TTL) return null;
    return !kind || it.kind === kind ? it : null;
  } catch {
    return null;
  }
}

export function clearIntent() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* sessionStorage недоступен */
  }
}

/** Путь возврата после входа — один раз: дальше пользователь ходит по сайту сам */
export function returnPath(): string | null {
  const it = peekIntent();
  if (!it || it.back) return null;
  clearIntent();
  // Данные для продолжения есть только у Лаборатории и идеи; остальным достаточно вернуться на страницу
  // Лаборатория переехала с «/» на /lab: действие, отложенное до переезда, продолжаем уже там
  const path = /^lab_/.test(it.kind) && (it.path === "/" || it.path.startsWith("/?")) ? `/lab${it.path.slice(1)}` : it.path;
  if (/^(lab_|idea)/.test(it.kind)) saveIntent(it.kind, it.data, path, true);
  return path;
}

/** Забрать отложенное действие этого вида (после входа) — данные или undefined */
export function takeIntent<T = unknown>(kind: IntentKind): { data?: T } | null {
  const it = peekIntent(kind);
  if (!it || !getAuthToken()) return null;
  clearIntent();
  return { data: it.data as T };
}

export function saveIntent(kind: IntentKind, data?: unknown, path?: string, back?: boolean) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ kind, data, path: path ?? location.pathname + location.search, at: Date.now(), back }));
  } catch {
    /* sessionStorage недоступен — действие просто не продолжится после входа */
  }
}

/** true — аккаунт есть, действие можно выполнять; false — гостю открыто окно регистрации, действие запомнено */
export function requireAuth(kind: IntentKind, data?: unknown, path?: string): boolean {
  if (getAuthToken()) return true;
  saveIntent(kind, data, path);
  authStore.openDialog("register", kind === "profile" ? "profile" : "create");
  return false;
}

/** Ссылка на профиль: гостю вместо пустого профиля — окно регистрации, после входа — /profile */
export const guardProfile = (e: { preventDefault(): void }) => requireAuth("profile", null, "/profile") || e.preventDefault();
