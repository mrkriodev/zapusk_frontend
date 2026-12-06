import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpen, ChevronRight, Languages, Search, Sparkles, X } from "lucide-react";
import Layout from "../../components/Layout";
import { getLang, getLocale, t } from "../../i18n/i18n";
import { formatHelpDate, helpArticles, helpChanges, helpPath } from "../../help/articles";
import HelpIcon from "../../help/HelpIcon";
import { searchHelp } from "../../help/search";

export default function HelpIndex() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const hits = useMemo(() => searchHelp(helpArticles, query), [query]);
  const searching = query.trim().length > 0;
  const setQuery = (value: string) => setParams(value ? { q: value } : {}, { replace: true });
  const locale = getLocale();

  return (
    // h1 «Инструкция» стоит сразу под шапкой — в шапке название не повторяем (как в «Документах»)
    <Layout>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-4xl pt-6 sm:pt-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
            <BookOpen className="h-[22px] w-[22px]" strokeWidth={1.7} />
          </span>
          <h1 className="mt-4 text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[36px]">{t("Инструкция")}</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted sm:text-base">{t("Как работать на платформе: коротко и по шагам — что нажать и что получится.")}</p>
          {getLang() !== "ru" && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-ink-2">
              <Languages className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
              {t("Инструкция доступна на русском языке.")}
            </p>
          )}

          <form role="search" onSubmit={(e) => e.preventDefault()} className="relative mt-6">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" strokeWidth={1.7} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Поиск по инструкции: например, «спецификация» или «STEP»")}
              aria-label={t("Поиск по инструкции")}
              data-testid="help-search"
              className="h-12 w-full rounded-full bg-card pl-11 pr-11 text-[15px] text-ink ring-1 ring-line outline-none transition-shadow placeholder:text-subtle focus:ring-2 focus:ring-accent [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button type="button" onClick={() => setQuery("")} aria-label={t("Очистить поиск")}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink">
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            )}
          </form>

          {searching ? (
            <section className="mt-6" aria-live="polite">
              <h2 className="text-sm font-medium text-muted">{t("Найдено: {n}", { n: hits.length })}</h2>
              {hits.length ? (
                <ul data-testid="help-results" className="mt-2 divide-y divide-line overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
                  {hits.map((hit) => (
                      <li key={`${hit.article.slug}#${hit.sectionId}`}>
                        <Link to={helpPath(hit.article.slug, hit.sectionId)} className="flex items-start gap-3 p-4 transition-colors hover:bg-panel-2 sm:p-5">
                          <HelpIcon name={hit.article.icon} className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-medium text-ink">{hit.sectionTitle}</span>
                            {hit.sectionId && <span className="block text-xs text-muted">{hit.article.title}</span>}
                            <span className="mt-1 block text-sm text-ink-2">{hit.snippet}</span>
                          </span>
                          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                        </Link>
                      </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-2xl bg-panel p-5 text-[15px] text-ink-2 ring-1 ring-line/70">
                  {t("Ничего не нашлось. Попробуйте другое слово или откройте раздел из списка.")}
                </p>
              )}
            </section>
          ) : (
            <>
              <ul data-testid="help-articles" className="mt-6 grid gap-3 sm:grid-cols-2">
                {helpArticles.map((article) => (
                    <li key={article.slug}>
                      <Link to={helpPath(article.slug)}
                        className="group flex h-full items-start gap-3.5 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 sm:p-5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-accent ring-1 ring-line/70">
                          <HelpIcon name={article.icon} className="h-5 w-5" strokeWidth={1.7} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium text-ink">{article.title}</span>
                          <span className="mt-1 block text-sm leading-snug text-muted">{article.description}</span>
                        </span>
                        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                      </Link>
                    </li>
                ))}
              </ul>

              {helpChanges.length > 0 && (
                <section className="mt-10" aria-labelledby="help-whats-new">
                  <h2 id="help-whats-new" className="flex items-center gap-2 text-[20px] font-medium tracking-tight text-ink">
                    <Sparkles className="h-5 w-5 text-accent" strokeWidth={1.7} />
                    {t("Что нового")}
                  </h2>
                  <ol data-testid="help-changelog" className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
                    {helpChanges.slice(0, 8).map((change) => (
                      <li key={change.id}>
                        <Link to={helpPath(change.article.slug, change.anchor)} className="flex flex-col gap-1 p-4 transition-colors hover:bg-panel-2 sm:flex-row sm:gap-5 sm:p-5">
                          <time dateTime={change.date} className="shrink-0 text-sm tabular-nums text-muted sm:w-36">{formatHelpDate(change.date, locale)}</time>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-medium text-ink">{change.title}</span>
                            {change.text && <span className="mt-0.5 block text-sm text-ink-2">{change.text}</span>}
                            <span className="mt-1 block text-xs text-accent-text">{change.article.title}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
