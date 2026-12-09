import { useSyncExternalStore } from "react";

/** Согласие на cookie и аналитику (баннер CookieBanner, строка в Настройках).
 *  «all» — «Принять»: можно загрузить Яндекс Метрику; «necessary» — «Только необходимые»: Метрика не грузится.
 *  null — выбора ещё нет: Метрика не грузится, показывается баннер. Выбор хранится в localStorage этого браузера. */
export type Consent = "all" | "necessary";

export const CONSENT_KEY = "zapusk.cookieConsent";

const isConsent = (v: unknown): v is Consent => v === "all" || v === "necessary";

function read(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return isConsent(v) ? v : null;
  } catch {
    return null;
  }
}

let current: Consent | null = read();
const listeners = new Set<() => void>();

export const getConsent = (): Consent | null => current;

export function setConsent(value: Consent) {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* localStorage недоступен — выбор действует до перезагрузки */
  }
  if (value === current) return;
  current = value;
  listeners.forEach((l) => l());
}

export function subscribeConsent(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export const useConsent = () => useSyncExternalStore(subscribeConsent, getConsent, () => null);

// Баннер можно открыть повторно ссылкой «Настройки cookie» в футере главной (SiteFooter)
let reopened = false;
const bannerListeners = new Set<() => void>();
const setReopened = (v: boolean) => {
  if (v === reopened) return;
  reopened = v;
  bannerListeners.forEach((l) => l());
};
export const openCookieSettings = () => setReopened(true);
export const closeCookieSettings = () => setReopened(false);
const subscribeBanner = (cb: () => void) => {
  bannerListeners.add(cb);
  return () => {
    bannerListeners.delete(cb);
  };
};
export const useCookieSettingsOpen = () => useSyncExternalStore(subscribeBanner, () => reopened, () => false);
