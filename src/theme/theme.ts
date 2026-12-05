import { useSyncExternalStore } from "react";
import { isBot } from "../utils/isBot";

/** Тема на экране */
export type Theme = "light" | "dark";
/** Выбор в настройках: «Как в системе» (по умолчанию), «Светлая», «Тёмная» */
export type ThemePref = "system" | Theme;
const STORAGE_KEY = "zapusk.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

// Явный выбор хранится как раньше ("light"/"dark"), поэтому сохранённая тема у существующих пользователей не сбрасывается.
// «Как в системе» — отсутствие ключа. Та же логика — во inline-скрипте index.html (тема до первого рендера).
function readStored(): ThemePref {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "dark" || v === "light" ? v : "system";
  } catch {
    return "system";
  }
}

const media: MediaQueryList | null = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
// Боты и автоматизированные браузеры: «как в системе» = светлая (индексируется и превьюится светлая версия)
const bot = isBot();
const systemTheme = (): Theme => (!bot && media?.matches ? "dark" : "light");

let pref: ThemePref = readStored();
let current: Theme = pref === "system" ? systemTheme() : pref;
const listeners = new Set<() => void>();

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#121212" : "#ffffff");
}

function update() {
  const next: Theme = pref === "system" ? systemTheme() : pref;
  const changed = next !== current;
  current = next;
  apply(current);
  return changed;
}

export const getTheme = (): Theme => current;
export const getThemePref = (): ThemePref => pref;

export function setThemePref(next: ThemePref) {
  if (next === pref) return;
  pref = next;
  try {
    if (next === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  update();
  listeners.forEach((l) => l());
}

/** Явный выбор светлой или тёмной темы */
export const setTheme = (theme: Theme) => setThemePref(theme);
export const toggleTheme = () => setTheme(current === "dark" ? "light" : "dark");

// Смена системной темы на лету — только пока выбрано «Как в системе»
const onSystemChange = () => {
  if (pref === "system" && update()) listeners.forEach((l) => l());
};
if (media) {
  if (typeof media.addEventListener === "function") media.addEventListener("change", onSystemChange);
  else media.addListener?.(onSystemChange);
}

// Выбор в другой вкладке
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    const next = readStored();
    if (next === pref) return;
    pref = next;
    update();
    listeners.forEach((l) => l());
  });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const useTheme = () => useSyncExternalStore(subscribe, getTheme);
export const useThemePref = () => useSyncExternalStore(subscribe, getThemePref);

apply(current);
