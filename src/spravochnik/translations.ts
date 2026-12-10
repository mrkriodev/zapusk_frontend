import { useEffect, useReducer, useSyncExternalStore } from "react";
import { getLang, subscribeLang, type Lang } from "../i18n/i18n";
import { textOf, type SpravPage, type SpravText } from "./content";

/**
 * Переводы статей справочника (en, zh): src/spravochnik/content-<lang>/<раздел>/<slug>.md.
 * Каждый язык — отдельный чанк, грузится при первом открытии справочника на этом языке.
 * Нет перевода страницы — она показывается по-русски с плашкой «Материалы доступны на русском» (RussianOnly).
 */
type Other = Exclude<Lang, "ru">;
const LOADERS: Record<Other, () => Promise<Record<string, string>>> = {
  en: () => import("./content-en").then((m) => m.default),
  zh: () => import("./content-zh").then((m) => m.default),
};

const cache: Partial<Record<Other, Map<string, SpravText>>> = {};
const loading: Partial<Record<Other, Promise<void>>> = {};

const keyOf = (section: string, slug: string) => `${section}/${slug}`;

function load(lang: Other): Promise<void> {
  loading[lang] ??= LOADERS[lang]().then((files) => {
    const map = new Map<string, SpravText>();
    for (const [file, raw] of Object.entries(files)) {
      const m = /^\.\/([^/]+)\/([^/]+)\.md$/.exec(file);
      if (m) map.set(keyOf(m[1], m[2]), textOf(raw));
    }
    cache[lang] = map;
  }).catch(() => {
    loading[lang] = undefined;
  });
  return loading[lang]!;
}

export type Localize = (page: SpravPage) => SpravPage & { translated: boolean };

/**
 * Страницы на языке интерфейса. ready: false — перевод ещё грузится (показывать статью рано: мелькнёт русский текст).
 * На ru — исходные страницы (translated: true: перевод не нужен).
 */
export function useSpravLocalize(): { ready: boolean; localize: Localize; lang: Lang } {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const other = lang === "ru" ? null : lang;
  const map = other ? cache[other] : undefined;
  useEffect(() => {
    if (other && !cache[other]) void load(other).then(rerender);
  }, [other]);
  const localize: Localize = (page) => {
    if (!other) return { ...page, translated: true };
    const text = map?.get(keyOf(page.section, page.slug));
    return text ? { ...page, ...text, translated: true } : { ...page, translated: false };
  };
  return { ready: !other || Boolean(map), localize, lang };
}
