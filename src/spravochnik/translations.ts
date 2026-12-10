import { useEffect, useReducer, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { getLang, subscribeLang, type Lang } from "../i18n/i18n";
import { textOf, type SpravPage, type SpravText } from "./content";

/**
 * Переводы статей справочника (en, zh): src/spravochnik/content-<lang>/<раздел>/<slug>.md.
 * Каждая статья — отдельный файл в /assets (?url), тексты языка загружаются fetch при первом открытии справочника на нём.
 * Нет перевода страницы — она показывается по-русски с плашкой «Материалы доступны на русском» (RussianOnly).
 * Файл не загрузился (сеть, новая выкладка) — ещё две попытки, затем русский текст с той же плашкой, а не пустая статья;
 * при переходе на другую страницу (в том числе соседнюю статью — компонент тот же) загрузка повторяется.
 * fetch, а не import(): неудачный import() чанка запоминают в module map Chrome до 156 (октябрь 2026), Firefox до 155 и Safari —
 * повтор не идёт в сеть.
 * Файлы грузятся независимо: не загрузился один — по-русски только эта статья, остальные переведены; недостающие
 * догружаются при следующем переходе.
 */
type Other = Exclude<Lang, "ru">;
const FILES: Record<Other, Record<string, string>> = {
  en: import.meta.glob("./content-en/*/*.md", { query: "?url", import: "default", eager: true }),
  zh: import.meta.glob("./content-zh/*/*.md", { query: "?url", import: "default", eager: true }),
};
/** Паузы перед повторами загрузки, мс */
const RETRY_DELAYS = [500, 1500];

const keyOf = (section: string, slug: string) => `${section}/${slug}`;
const keyOfFile = (file: string) => /\/([^/]+)\/([^/]+)\.md$/.exec(file)?.slice(1, 3).join("/") ?? null;

/** Какие статьи переведены — известно до загрузки текстов: для hreflang */
const TRANSLATED: Record<Other, ReadonlySet<string>> = {
  en: new Set(Object.keys(FILES.en).map(keyOfFile).filter((k) => k !== null)),
  zh: new Set(Object.keys(FILES.zh).map(keyOfFile).filter((k) => k !== null)),
};

/** Языки, на которых есть статья (ru — всегда) */
export const spravLangs = (page: Pick<SpravPage, "section" | "slug">): Lang[] =>
  ["ru", ...(["en", "zh"] as const).filter((l) => TRANSLATED[l].has(keyOf(page.section, page.slug)))];

const cache: Partial<Record<Other, Map<string, SpravText>>> = {};
const failed: Partial<Record<Other, boolean>> = {};
/** Не все файлы языка загрузились — при переходе догружаем недостающие */
const partial: Partial<Record<Other, boolean>> = {};
const loading: Partial<Record<Other, Promise<void>>> = {};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      // Повтор — по другому адресу (?r=n) и мимо HTTP-кэша: ни браузер, ни прокси не отдадут прежнюю ошибку
      const res = await fetch(attempt ? `${url}?r=${attempt}` : url, attempt ? { cache: "reload" } : undefined);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.text();
    } catch (e) {
      if (attempt >= RETRY_DELAYS.length) throw e;
      await wait(RETRY_DELAYS[attempt]);
    }
  }
}

function load(lang: Other): Promise<void> {
  const have = cache[lang];
  const todo = Object.entries(FILES[lang]).filter(([file]) => { const key = keyOfFile(file); return key !== null && !have?.has(key); });
  loading[lang] ??= Promise.allSettled(todo.map(async ([file, url]) => [keyOfFile(file)!, await fetchText(url)] as const))
    .then((results) => {
      const map = new Map(have);
      for (const r of results) if (r.status === "fulfilled") map.set(r.value[0], textOf(r.value[1]));
      const missing = results.some((r) => r.status === "rejected");
      partial[lang] = missing;
      // Ни одного файла — как раньше: русский текст с плашкой (ready), кэша нет — следующий переход повторит
      if (map.size) cache[lang] = map;
      failed[lang] = map.size === 0;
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
    if (other && (!cache[other] || partial[other])) void load(other).then(rerender);
  }, [other, pathname]);
  const localize: Localize = (page) => {
    if (!other) return { ...page, translated: true };
    const text = map?.get(keyOf(page.section, page.slug));
    return text ? { ...page, ...text, translated: true } : { ...page, translated: false };
  };
  return { ready: !other || Boolean(map) || Boolean(failed[other]), localize, lang };
}
