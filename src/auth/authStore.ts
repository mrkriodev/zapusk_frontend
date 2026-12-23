import { useSyncExternalStore } from "react";
import { reachGoal } from "../analytics/metrika";

// Аккаунт пользователя (почта + пароль, ТЗ 2.1). Токен и данные аккаунта хранятся в этом браузере.
// Без входа API работает по отпечатку браузера (X-User-Id); при входе его объекты переходят в аккаунт.
export type AccountUser = {
  id: string;
  email: string;
  name: string | null;
  is_admin?: boolean;
  created_at: string;
  last_login_at: string | null;
  conversation_count?: number;
  /** Тариф (T118): FREE | MIN | PRO | MAX */
  plan?: string | null;
  /** Права в Студии от сервера (T118); если есть — главнее клиентского флага */
  studio?: { lightweight_only?: boolean; can_download?: boolean } | null;
  /** T180: false — пароля нет, в профиле «Установить пароль» без текущего */
  has_password?: boolean;
  /** P1 (9.6.1): @id без «@»; сменить можно один раз — пока handle_change_available */
  handle?: string | null;
  handle_change_available?: boolean;
  /** Legal v2: принятые версии документов ниже текущих — до повторного принятия работать нельзя (окно LegalReacceptDialog) */
  legal_reaccept_required?: boolean;
  /** Текущие версии документов на сервере */
  /** Какие согласия нужно принять заново: пакет условий и/или согласие на обработку ПДн. */
  legal_reaccept?: ("terms_bundle" | "pdn_consent")[];
  /** Пользователь отозвал согласие на обработку ПДн: pdn_consent в legal_reaccept не приходит, имя в профиле стёрто */
  pdn_consent_revoked?: boolean;
  legal_current?: { terms_version: string; pdn_consent_version: string } | null;
};

type AuthState = {
  token: string | null;
  user: AccountUser | null;
  /** Окно «Вход / Регистрация» */
  dialog: null | "login" | "register";
  /** T180: окно открыто попыткой гостя что-то создать — заголовок «Зарегистрируйтесь или войдите» */
  reason?: "create" | "profile" | null;
  /** Сообщение после входа: сколько объектов перешло в аккаунт */
  notice: string | null;
  /** T132: открытое экран-ограничение пробного режима или тарифа */
  gate?: import("../access/gate").Gate | null;
  /** Сервер ответил 403 legal_reaccept_required — окно повторного принятия, даже если /users/me ещё не перечитан */
  reaccept?: boolean;
};

const TOKEN_KEY = "zapusk.authToken";
/** T180: отложенное действие гостя (auth/guard.ts) */
export const INTENT_KEY = "zapusk.authIntent";
const USER_KEY = "zapusk.authUser";

function readUser(): AccountUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AccountUser) : null;
  } catch {
    return null;
  }
}

let state: AuthState = { token: localStorage.getItem(TOKEN_KEY), user: readUser(), dialog: null, notice: null };
const listeners = new Set<() => void>();
/** Смена аккаунта во вкладке: выход (кнопкой, по 401, истёкшая сессия), вход, вход другим пользователем.
 *  Срабатывает в самом хранилище — не зависит от того, какие компоненты сейчас смонтированы */
type AccountChange = (prev: string | null, next: string | null) => void;
const accountListeners = new Set<AccountChange>();
export const onAccountChange = (cb: AccountChange) => {
  accountListeners.add(cb);
  return () => {
    accountListeners.delete(cb);
  };
};
const emit = (next: Partial<AuthState>) => {
  const prevId = state.user?.id ?? null;
  const wasIn = !!state.token;
  state = { ...state, ...next };
  const nextId = state.user?.id ?? null;
  // Выход и повторный вход тем же пользователем — две смены (A → гость → A), а не «ничего не изменилось»
  if (prevId !== nextId || wasIn !== !!state.token) accountListeners.forEach((l) => l(wasIn ? prevId : null, state.token ? nextId : null));
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const useAuth = () => useSyncExternalStore(subscribe, () => state);
export const getAuthToken = () => state.token;
export const getAuthUser = () => state.user;
/** Текущее состояние входа вне React (например, открыто ли поверх окно входа или ограничения) */
export const getAuthState = () => state;

export const authStore = {
  signIn(token: string, user: AccountUser, notice: string | null) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    emit({ token, user, dialog: null, reason: null, notice });
  },
  setUser(user: AccountUser) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    emit({ user });
  },
  signOut() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    emit({ token: null, user: null, notice: null, reaccept: false });
  },
  openDialog: (mode: "login" | "register" = "login", reason?: "create" | "profile") => {
    // Цель Метрики: открыли форму регистрации (кнопкой «Зарегистрироваться» или переключением из формы входа)
    if (mode === "register") reachGoal("signup_start");
    // Переключение «Вход ↔ Регистрация» внутри окна сохраняет причину
    emit({ dialog: mode, notice: null, reason: reason ?? (state.dialog ? state.reason : null) });
  },
  /** Гость закрыл окно, не войдя: отложенное действие отменяется */
  closeDialog: () => {
    if (!state.token) sessionStorage.removeItem(INTENT_KEY);
    emit({ dialog: null, reason: null });
  },
  dismissNotice: () => emit({ notice: null }),
  /** 403 legal_reaccept_required от любой ручки */
  requireReaccept: () => { if (state.token && !state.reaccept) emit({ reaccept: true }); },
  /** Повторное принятие сохранено: сервер вернул пользователя с legal_reaccept_required=false */
  reacceptDone(user: AccountUser) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    emit({ user, reaccept: false });
  },
  showGate: (gate: AuthState["gate"]) => emit({ gate }),
};

/** Имя для показа: имя аккаунта или часть почты до @ */
/** Нужно ли повторно принять документы (окно поверх всего приложения) */
export const needsReaccept = (s: Pick<AuthState, "token" | "user" | "reaccept">) => !!s.token && (!!s.user?.legal_reaccept_required || !!s.reaccept);

export const displayName = (user: AccountUser | null) => user?.name?.trim() || user?.email.split("@")[0] || null;
