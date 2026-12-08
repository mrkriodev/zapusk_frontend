import { brandName } from "../i18n/i18n";
import type { HelpArticle } from "./articles";

/** Заголовок вкладки статьи — тот же, что ждёт пререндер (scripts/help-articles.mjs); бренд на ru «ЗАПУСК», на en/zh ZAPUSK */
export const helpArticleTitle = (article: Pick<HelpArticle, "title">) => `${article.title} — Инструкция | ${brandName()}`;
