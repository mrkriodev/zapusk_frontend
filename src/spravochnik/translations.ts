import { useEffect, useReducer, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { getLang, subscribeLang, type Lang } from "../i18n/i18n";
import { textOf, type SpravPage, type SpravText } from "./content";

/**
 * Переводы статей справочника (en, zh): src/spravochnik/content-<lang>/<раздел>/<slug>.md.
 * Заголовок, описание и h1 всех статей (?meta, несколько КБ) — в бандле: списки, «Ещё в разделе», ссылки из Инструкции.
 * Полный текст — отдельный файл в /assets (?url): fetch только статьи, которую открыли (не все файлы языка).
 * Пока текст грузится — русская статья с индикатором «Загружаем перевод…» (aria-busy), не пустая область.
 * Нет перевода страницы — она показывается по-русски с плашкой «Материалы доступны на русском» (RussianOnly).
 * Файл не загрузился (сеть, новая выкладка) — ещё две попытки, затем русский текст с той же плашкой;
 * при переходе на другую страницу (в том числе соседнюю статью — компонент тот же) и обратно загрузка повторяется.
 * fetch, а не import(): неудачный import() чанка запоминают в module map Chrome до 156 (октябрь 2026), Firefox до 155 и Safari —
 * повтор не идёт в сеть.
 */
type Other = Exclude<Lang, "ru">;
const FILES: Record<Other, Record<string, string>> = {
  en: import.meta.glob<string>("./content-en/*/*.md", { query: "?url", import: "default", eager: true }),
  zh: import.meta.glob<string>("./content-zh/*/*.md", { query: "?url", import: "default", eager: true }),
};
const META_RAW: Record<Other, Record<string, string>> = {
  en: import.meta.glob<string>("./content-en/*/*.md", { query: "?meta", import: "default", eager: true }),
  zh: import.meta.glob<string>("./content-zh/*/*.md", { query: "?meta", import: "default", eager: true }),
};
/** Паузы перед повторами загрузки, мс */
const RETRY_DELAYS = [500, 1500];

const keyOf = (section: string, slug: string) => `${section}/${slug}`;
const keyOfFile = (file: string) => /\/([^/]+)\/([^/]+)\.md$/.exec(file)?.slice(1, 3).join("/") ?? null;
const byKey = (files: Record<string, string>) =>
  new Map(Object.entries(files).flatMap(([file, v]) => { const k = keyOfFile(file); return k ? [[k, v] as const] : []; }));

const URLS: Record<Other, Map<string, string>> = { en: byKey(FILES.en), zh: byKey(FILES.zh) };
type SpravMeta = Pick<SpravPage, "title" | "description" | "h1">;
const metaOf = (raw: string): SpravMeta => { const { title, description, h1 } = textOf(raw); return { title, description, h1 }; };
const META: Record<Other, Map<string, SpravMeta>> = {
  en: new Map([...byKey(META_RAW.en)].map(([k, raw]) => [k, metaOf(raw)])),
  zh: new Map([...byKey(META_RAW.zh)].map(([k, raw]) => [k, metaOf(raw)])),
};

/** Языки, на которых есть статья (ru — всегда): для hreflang */
export const spravLangs = (page: Pick<SpravPage, "section" | "slug">): Lang[] =>
  ["ru", ...(["en", "zh"] as const).filter((l) => URLS[l].has(keyOf(page.section, page.slug)))];

/** Загруженные тексты и неудачи — по файлу: `${lang}:${section}/${slug}` */
const texts = new Map<string, SpravText>();
const failed = new Set<string>();
const loading = new Map<string, Promise<void>>();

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

function load(id: string, url: string): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    failed.delete(id);
    p = fetchText(url)
      .then((raw) => { texts.set(id, textOf(raw)); }, () => { failed.add(id); })
      .finally(() => { loading.delete(id); });
    loading.set(id, p);
  }
  return p;
}

export type Localize = (page: SpravPage) => SpravPage & { translated: boolean };
/** Статья: ready — текст на языке интерфейса (или перевода нет / не загрузился — русский с плашкой); loading — грузится */
export type SpravStatus = "ready" | "loading";

/**
 * localize — заголовок, описание и h1 на языке интерфейса (для списков и ссылок; полный текст — у загруженной статьи).
 * article — открытая статья: её текст загружается; пока идёт загрузка — русская страница и status: "loading".
 * На ru — исходные страницы (translated: true: перевод не нужен).
 */
export function useSpravLocalize(article?: SpravPage | null): {
  localize: Localize;
  lang: Lang;
  page: (SpravPage & { translated: boolean }) | null;
  status: SpravStatus;
} {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const other = lang === "ru" ? null : lang;
  const key = article ? keyOf(article.section, article.slug) : null;
  const url = other && key ? URLS[other].get(key) : undefined;
  const id = other && key ? `${other}:${key}` : "";
  // pathname в зависимостях: после сбоя соседняя статья открывается в том же компоненте — повторяем загрузку
  const { pathname } = useLocation();
  useEffect(() => {
    if (url && !texts.has(id)) {
      const retry = failed.has(id);
      void load(id, url).then(rerender);
      if (retry) rerender(); // повтор после сбоя: вместо плашки — снова индикатор загрузки
    }
  }, [id, url, pathname]);
  const localize: Localize = (page) => {
    if (!other) return { ...page, translated: true };
    const k = keyOf(page.section, page.slug);
    const meta = texts.get(`${other}:${k}`) ?? META[other].get(k);
    return meta ? { ...page, ...meta, translated: true } : { ...page, translated: false };
  };
  if (!article) return { localize, lang, page: null, status: "ready" };
  if (!other) return { localize, lang, page: { ...article, translated: true }, status: "ready" };
  const text = texts.get(id);
  if (text) return { localize, lang, page: { ...article, ...text, translated: true }, status: "ready" };
  // Загрузка ещё не началась (первый рендер) или идёт — русская статья с индикатором; не загрузилась — с плашкой
  const busy = Boolean(url) && !failed.has(id);
  return { localize, lang, page: { ...article, translated: false }, status: busy ? "loading" : "ready" };
}
