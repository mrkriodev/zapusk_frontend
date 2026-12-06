import seo from "../seo/pages.json";
import type { HelpArticle } from "./articles";

/** Заголовок вкладки статьи — тот же, что ждёт пререндер (scripts/help-articles.mjs) */
export const helpArticleTitle = (article: Pick<HelpArticle, "title">) => `${article.title} — Инструкция | ${seo.brand}`;
