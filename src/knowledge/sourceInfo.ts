import { getLang } from "../i18n/i18n";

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
};

/** Ссылка только на http/https; иначе null — текст выводится без ссылки */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

const clean = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Название источника: title, иначе имя файла, как раньше */
export const sourceName = (s: SourceInfo) => clean(s.title) ?? s.file_name ?? s.source;

/** Автор — перед разделом и страницей в строке сведений */
export const sourceAuthors = (s: SourceInfo) => clean(s.authors);

/** Кавычки языка интерфейса */
export function quoted(text: string) {
  const lang = getLang();
  return lang === "ru" ? `«${text}»` : `“${text}”`;
}

// Как на сервере (одна цитата на источник): source_id наружу не приходит, поэтому — ссылка из реестра,
// иначе имя файла без учёта регистра
const sourceKey = (s: SourceInfo) => s.file_id || safeUrl(s.source_url) || (s.source ?? "").trim().toLowerCase();

/** Пустой excerpt у цитаты: номер первого фрагмента того же источника, где цитата приведена */
export function quotedIn(sources: SourceInfo[], index: number): number | null {
  const s = sources[index];
  if (s.display_mode !== "quote" || clean(s.excerpt)) return null;
  const key = sourceKey(s);
  const first = sources.findIndex((o, i) => i !== index && sourceKey(o) === key && !!clean(o.excerpt));
  if (first < 0) return null;
  return sources[first].citation_id ?? first + 1;
}

export const citationAnchor = (scope: string, n: number) => `${scope}-src-${n}`;

