import { useEffect, useReducer, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { getLang, subscribeLang, type Lang } from "../i18n/i18n";
import { textOf, type SpravPage, type SpravText } from "./content";

/**
 * Переводы статей справочника (en, zh): src/spravochnik/content-<lang>/<раздел>/<slug>.md.
 * Каждый язык — отдельный чанк, грузится при первом открытии справочника на этом языке.
 * Нет перевода страницы — она показывается по-русски с плашкой «Материалы доступны на русском» (RussianOnly).
 * Чанк не загрузился (сеть, новая выкладка) — ещё две попытки, затем русский текст с той же плашкой, а не пустая статья;
 * при переходе на другую страницу (в том числе соседнюю статью — компонент тот же) загрузка повторяется.
 */
type Other = Exclude<Lang, "ru">;
const LOADERS: Record<Other, () => Promise<Record<string, string>>> = {
  en: () => import("./content-en").then((m) => m.default),
  zh: () => import("./content-zh").then((m) => m.default),
};
/** Паузы перед повторами загрузки чанка, мс */
const RETRY_DELAYS = [500, 1500];

const keyOf = (section: string, slug: string) => `${section}/${slug}`;

/** Какие статьи переведены — известно при сборке (vite.config.ts), до загрузки чанка: для hreflang */
const TRANSLATED: Record<Other, ReadonlySet<string>> = (() => {
  const list = typeof __SPRAV_TRANSLATIONS__ === "undefined" ? { en: [], zh: [] } : __SPRAV_TRANSLATIONS__;
  return { en: new Set(list.en), zh: new Set(list.zh) };
})();

/** Языки, на которых есть статья (ru — всегда) */
export const spravLangs = (page: Pick<SpravPage, "section" | "slug">): Lang[] =>
  ["ru", ...(["en", "zh"] as const).filter((l) => TRANSLATED[l].has(keyOf(page.section, page.slug)))];

const cache: Partial<Record<Other, Map<string, SpravText>>> = {};
const failed: Partial<Record<Other, boolean>> = {};
const loading: Partial<Record<Other, Promise<void>>> = {};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(lang: Other): Promise<Record<string, string>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await LOADERS[lang]();
    } catch (e) {
      if (attempt >= RETRY_DELAYS.length) throw e;
      await wait(RETRY_DELAYS[attempt]);
    }
  }
}

function load(lang: Other): Promise<void> {
  loading[lang] ??= fetchWithRetry(lang).then((files) => {
    const map = new Map<string, SpravText>();
    for (const [file, raw] of Object.entries(files)) {
      const m = /^\.\/([^/]+)\/([^/]+)\.md$/.exec(file);
      if (m) map.set(keyOf(m[1], m[2]), textOf(raw));
    }
    cache[lang] = map;
    failed[lang] = false;
  }).catch(() => {
    failed[lang] = true;
  }).finally(() => {
    loading[lang] = undefined;
  });
  return loading[lang]!;
}

export type Localize = (page: SpravPage) => SpravPage & { translated: boolean };

/**
 * Страницы на языке интерфейса. ready: false — перевод ещё грузится (показывать статью рано: мелькнёт русский текст).
 * На ru — исходные страницы (translated: true: перевод не нужен). Перевод не загрузился — ready: true, страницы русские.
 */
export function useSpravLocalize(): { ready: boolean; localize: Localize; lang: Lang } {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const other = lang === "ru" ? null : lang;
  const map = other ? cache[other] : undefined;
  // pathname в зависимостях: после сбоя соседняя статья открывается в том же компоненте — повторяем загрузку
  const { pathname } = useLocation();
  useEffect(() => {
    if (other && !cache[other]) void load(other).then(rerender);
  }, [other, pathname]);
  const localize: Localize = (page) => {
    if (!other) return { ...page, translated: true };
    const text = map?.get(keyOf(page.section, page.slug));
    return text ? { ...page, ...text, translated: true } : { ...page, translated: false };
  };
  return { ready: !other || Boolean(map) || Boolean(failed[other]), localize, lang };
}
