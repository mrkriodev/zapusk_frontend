// Словари en/zh (~240 kB) грузятся отдельным чанком только для не-русского интерфейса (T75):
// русский — исходный язык ключей, ему словарь не нужен.
type Dict = Record<string, string>;
let dictionaries: Record<"en" | "zh", Dict> | null = null;
let loadingDicts: Promise<void> | null = null;

/** Загрузить словари переводов (однократно). Ошибка загрузки не ломает интерфейс: остаётся русский текст. */
export function loadDictionaries(): Promise<void> {
  loadingDicts ??= import("./dict")
    .then((m) => { dictionaries = m.dictionaries; })
    .catch(() => { loadingDicts = null; });
  return loadingDicts;
}

/** Словарь языка, если он уже загружен */
export const getDictionary = (lang: Lang): Dict | null => (lang === "ru" ? null : dictionaries?.[lang] ?? null);

export type Lang = "ru" | "en" | "zh";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
  { code: "zh", label: "中文" },
];

const STORAGE_KEY = "zapusk.lang";
const LOCALES: Record<Lang, string> = { ru: "ru-RU", en: "en-US", zh: "zh-CN" };

function readStored(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "ru" || v === "en" || v === "zh") return v;
  } catch {
    /* localStorage недоступен */
  }
  return "ru";
}

let current: Lang = readStored();
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;
/** Локаль для toLocaleString / Intl */
export const getLocale = (): string => LOCALES[current];

/** Название платформы на языке интерфейса: «Запуск» по-русски, Zapusk на остальных языках. */
const BRAND: Record<Lang, string> = { ru: "Запуск", en: "Zapusk", zh: "Zapusk" };
export const brandName = (lang: Lang = current): string => BRAND[lang];

function applyDocumentLang() {
  document.documentElement.lang = current;
  document.title = BRAND[current];
}

let pendingLang: Lang | null = null;

export function setLang(lang: Lang) {
  if (lang === current) return;
  if (lang !== "ru" && !dictionaries) {
    // Сначала словарь, потом переключение: без него t() вернул бы русский текст
    pendingLang = lang;
    void loadDictionaries().then(() => {
      if (pendingLang === lang && dictionaries) applyLang(lang);
    });
    return;
  }
  pendingLang = null;
  applyLang(lang);
}

function applyLang(lang: Lang) {
  if (lang === current) return;
  pendingLang = null;
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignore */
  }
  applyDocumentLang();
  listeners.forEach((l) => l());
}

export function subscribeLang(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Перевод интерфейса. Ключ — исходная русская строка.
 * Подстановки: t("Шаг {step} / {total}", { step: 1, total: 5 }).
 * Если перевода нет — возвращается русская строка.
 */
export function t(ru: string, vars?: Record<string, string | number>): string {
  let s = current === "ru" ? ru : dictionaries?.[current][ru] ?? ru;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

applyDocumentLang();
