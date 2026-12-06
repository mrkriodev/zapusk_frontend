/**
 * Frontmatter страниц справочника: строки «ключ: значение», значения в кавычках — JSON-строки.
 * Строки с # — комментарии. Тот же разбор в scripts/spravochnik-pages.mjs (пререндер и sitemap).
 */
export function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  if (!m) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    data[key] = value.startsWith('"') ? (JSON.parse(value) as string) : value;
  }
  return { data, body: raw.slice(m[0].length) };
}

/** Пометки для редактора и инженера ([проверить], [проверить право цитирования] …) на сайт не выводятся */
export const REVIEW_MARK = /\s*\[проверить[^\]]*\]/g;
export const stripReviewMarks = (s: string) => s.replace(REVIEW_MARK, "");
