import type { HelpArticle } from "./articles";

// Поиск по статьям на клиенте: все слова запроса должны найтись в разделе (по началу слова, без учёта
// регистра и ё/е). Заголовок статьи и раздела весит больше текста.

export type HelpHit = { article: HelpArticle; sectionId: string; sectionTitle: string; snippet: string; score: number };

export const normalize = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** Слова запроса; окончания у длинных слов отрезаем, чтобы «файлы» находило «файл» и «файлов» */
export function queryTerms(query: string): string[] {
  return normalize(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .map((w) => (w.length > 5 ? w.slice(0, w.length - 2) : w));
}

const hasWordStart = (text: string, term: string) => {
  let at = text.indexOf(term);
  while (at !== -1) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) return true;
    at = text.indexOf(term, at + 1);
  }
  return false;
};

function snippetAround(text: string, term: string, size = 160): string {
  const at = normalize(text).indexOf(term);
  if (at < 0 || text.length <= size) return text.length > size ? `${text.slice(0, size).trim()}…` : text;
  const start = Math.max(0, at - 50);
  const end = Math.min(text.length, start + size);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

export function searchHelp(articles: HelpArticle[], query: string, limit = 20): HelpHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  const hits: HelpHit[] = [];
  for (const article of articles) {
    const articleTitle = normalize(article.title);
    for (const section of article.sections) {
      const title = normalize(section.title);
      const text = normalize(section.text);
      const all = `${articleTitle} ${title} ${text}`;
      if (!terms.every((term) => hasWordStart(all, term))) continue;
      let score = 0;
      for (const term of terms) {
        if (hasWordStart(title, term)) score += 5;
        if (hasWordStart(articleTitle, term)) score += 2;
        if (hasWordStart(text, term)) score += 1;
      }
      if (!section.id) score += 1;
      hits.push({
        article,
        sectionId: section.id,
        sectionTitle: section.id ? section.title : article.title,
        snippet: snippetAround(section.text || article.description, terms.find((term) => text.includes(term)) ?? terms[0]),
        score,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.article.order - b.article.order).slice(0, limit);
}
