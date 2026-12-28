import { getLang, t } from "../i18n/i18n";

/** Сведения об источнике фрагмента ядра знаний: все поля необязательны, без них вид прежний. */
export type SourceInfo = {
  citation_id?: number | null;
  source: string;
  file_id?: string | null;
  file_name?: string | null;
  excerpt?: string | null;
  title?: string | null;
  authors?: string | null;
  source_url?: string | null;
  license?: string | null;
  license_url?: string | null;
  display_mode?: "full" | "quote" | null;
  truncated?: boolean | null;
  /** Источник распознан со скана (OCR); нет поля — обычный текст */
  ocr?: boolean | null;
  /** Пометка сервера под источником, уже на языке вопроса (например, цитата не показывается: у источника не заполнены
   *  автор или ссылка). Нет поля — вид прежний */
  notice?: string | null;
};

/** Ссылка только на http:// и https:// с непустым хостом, без пробелов; иначе null — текст выводится без ссылки */
export function safeUrl(url: string | null | undefined): string | null {
  const v = (url ?? "").trim();
  if (!/^https?:\/\/[^\s/?#]+/i.test(v) || /\s/.test(v)) return null;
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname ? u.href : null;
  } catch {
    return null;
  }
}

const clean = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Известные значения с сервера, которые переводятся на клиенте; остальные выводятся как есть */
const KNOWN_TITLES = new Set(["Справочник ЗАПУСК"]);
const KNOWN_LICENSES: Record<string, string> = { "public domain": "общественное достояние" };

/** Название источника: title, иначе имя файла, как раньше */
export const sourceName = (s: SourceInfo) => {
  const title = clean(s.title);
  if (title) return KNOWN_TITLES.has(title) ? t(title) : title;
  return s.file_name ?? s.source;
};

/** Лицензия: известные значения — на языке интерфейса */
export const licenseName = (license: string) => {
  const known = KNOWN_LICENSES[license.toLowerCase()];
  return known ? t(known) : license;
};

/** Страница фрагмента: «стр. 5»; фрагмент через несколько страниц (page_end больше page) — «стр. 5–7».
 *  У цитаты сервер присылает страницы самой цитаты. Нет page_end — вид прежний. */
export function pagesLabel(page: number, pageEnd?: number | null) {
  return typeof pageEnd === "number" && pageEnd > page
    ? t("стр. {page}–{page_end}", { page, page_end: pageEnd })
    : t("стр. {page}", { page });
}

/** Автор — перед разделом и страницей в строке сведений */
export const sourceAuthors = (s: SourceInfo) => clean(s.authors);

/** Кавычки языка интерфейса */
export function quoted(text: string) {
  const lang = getLang();
  return lang === "ru" ? `«${text}»` : `“${text}”`;
}

// Как на сервере (одна цитата на источник): имя файла без учёта регистра; название и ссылка только сужают
const nameKey = (s: SourceInfo) => (s.source ?? "").trim().toLowerCase();
const sameSource = (a: SourceInfo, b: SourceInfo) =>
  nameKey(a) !== "" && nameKey(a) === nameKey(b) && clean(a.title) === clean(b.title) && safeUrl(a.source_url) === safeUrl(b.source_url);

/** Пустой excerpt у цитаты: номер более раннего фрагмента того же источника, где цитата приведена.
 *  Нет пары или их несколько — null: отсылку не показываем. */
export function quotedIn(sources: SourceInfo[], index: number): number | null {
  const s = sources[index];
  if (s.display_mode !== "quote" || clean(s.excerpt)) return null;
  const pairs = sources
    .map((o, i) => ({ o, i }))
    .filter(({ o, i }) => i < index && o.display_mode === "quote" && !!clean(o.excerpt) && sameSource(o, s));
  if (pairs.length !== 1) return null;
  const { o, i } = pairs[0];
  return o.citation_id ?? i + 1;
}

/** Пункт списка источников: после перехода по [k] — обводка и подсветка, пока на нём фокус.
 *  scroll-my-3 (12px) больше обводки с отступом (4+2px): после прокрутки к пункту она не срезается краем ленты или шапкой */
export const CITE_TARGET = "scroll-my-3 outline-none data-[cite-target]:bg-accent-soft data-[cite-target]:outline-solid data-[cite-target]:outline-2 data-[cite-target]:outline-offset-4 data-[cite-target]:outline-accent";

export const citationAnchor = (scope: string, n: number) => `${scope}-src-${n}`;

