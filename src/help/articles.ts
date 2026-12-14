import { SHOW_OPEN_SOURCE } from "../config/features";
import { blockText, parseFrontmatter, parseMarkdown, type Block } from "./markdown";

// Статьи «Инструкции» — markdown-файлы src/help/content/*.md, «Что нового» — src/help/changelog/*.md.
// Новый файл подхватывается сам: компоненты править не нужно (src/help/README.md).

/** Флаги сборки, которыми скрываются статьи (поле flag во frontmatter) */
export const HELP_FLAGS: Record<string, boolean> = {
  USER_FILES: import.meta.env.VITE_USER_FILES_ENABLED === "1",
  BILLING: import.meta.env.VITE_BILLING_ENABLED === "1",
  PROJECTS: import.meta.env.VITE_PROJECTS_ENABLED === "1",
  OPEN_SOURCE: SHOW_OPEN_SOURCE,
};

const flagOn = (flag: string | undefined) => !flag || HELP_FLAGS[flag] === true;

export type HelpSection = { id: string; title: string; text: string };

export type HelpArticle = {
  slug: string;
  title: string;
  description: string;
  order: number;
  /** Маршруты приложения, которые описывает статья (через запятую во frontmatter) */
  routes: string[];
  flag: string;
  updated: string;
  icon: string;
  blocks: Block[];
  /** Разделы статьи для поиска: текст до первого заголовка — раздел с пустым id */
  sections: HelpSection[];
};

export type HelpChange = { id: string; date: string; title: string; text: string; article: HelpArticle; anchor: string };

const slugOf = (file: string) => file.replace(/^.*\//, "").replace(/\.md$/, "");

function sectionsOf(blocks: Block[], title: string): HelpSection[] {
  const out: HelpSection[] = [{ id: "", title, text: "" }];
  for (const block of blocks) {
    if (block.type === "heading") out.push({ id: block.id, title: block.text, text: "" });
    else out[out.length - 1].text += (out[out.length - 1].text ? " " : "") + blockText(block);
  }
  return out;
}

const articleFiles = import.meta.glob<string>("./content/*.md", { query: "?raw", import: "default", eager: true });
const changeFiles = import.meta.glob<string>("./changelog/*.md", { query: "?raw", import: "default", eager: true });

export const helpArticles: HelpArticle[] = Object.entries(articleFiles)
  .map(([file, source]) => {
    const { data, body } = parseFrontmatter(source);
    const blocks = parseMarkdown(body);
    const title = data.title || slugOf(file);
    return {
      slug: slugOf(file),
      title,
      description: data.description ?? "",
      order: Number(data.order) || 999,
      routes: (data.route ?? "").split(",").map((r) => r.trim()).filter(Boolean),
      flag: data.flag ?? "",
      updated: data.updated ?? "",
      icon: data.icon ?? "",
      blocks,
      sections: sectionsOf(blocks, title),
    };
  })
  .filter((a) => flagOn(a.flag))
  .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));

export const findArticle = (slug: string | undefined) => helpArticles.find((a) => a.slug === slug);

/** Записи «Что нового», от новых к старым; записи о скрытых статьях не показываются */
export const helpChanges: HelpChange[] = Object.entries(changeFiles)
  .flatMap(([file, source]) => {
    const { data, body } = parseFrontmatter(source);
    const [slug, anchor = ""] = (data.article ?? "").split("#");
    const article = findArticle(slug);
    if (!article) return [];
    return [{ id: slugOf(file), date: data.date ?? "", title: data.title ?? article.title, text: body.trim().replace(/\s+/g, " "), article, anchor }];
  })
  .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

/** Ссылка на статью (и раздел) */
export const helpPath = (slug: string, anchor = "") => `/help/${slug}${anchor ? `#${anchor}` : ""}`;

/** Дата YYYY-MM-DD → «6 декабря 2026» на языке интерфейса */
export function formatHelpDate(date: string, locale: string): string {
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
}
