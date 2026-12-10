import { useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronDown, ExternalLink, Languages } from "lucide-react";
import Layout from "../../components/Layout";
import Breadcrumbs from "../../components/Breadcrumbs";
import SeeAlso from "../../components/SeeAlso";
import { spravForHelp } from "../../seo/crosslinks";
import { SPRAV_PAGES } from "../../spravochnik/content";
import { useSpravLocalize } from "../../spravochnik/translations";
import Seo from "../../seo/Seo";
import { getLang, getLocale, t } from "../../i18n/i18n";
import { findArticle, formatHelpDate, helpArticles, helpPath } from "../../help/articles";
import HelpIcon from "../../help/HelpIcon";
import { helpArticleTitle } from "../../help/seo";
import { useHashScroll } from "../../help/useHashScroll";
import { useActiveHeading } from "../../help/useActiveHeading";
import Markdown from "../../help/Markdown";
import NotFound from "../NotFound/NotFound";

/**
 * Оглавление: заголовки второго уровня статьи. Текущий раздел — полужирный, цветом акцента, aria-current="location".
 * Ширину и перенос строки задаёт невидимая полужирная копия текста — при смене выделения строки не прыгают.
 */
function Toc({ items, active, onSelect }: { items: { id: string; text: string }[]; active: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="space-y-1 text-sm">
      {items.map((item) => {
        const current = item.id === active;
        return (
          <li key={item.id}>
            <a href={`#${item.id}`} data-testid="help-toc-item" data-id={item.id} aria-current={current ? "location" : undefined} onClick={() => onSelect(item.id)}
              className={`block rounded-lg px-2.5 py-1.5 transition-colors hover:bg-panel-2 ${current ? "text-accent-text" : "text-ink-2 hover:text-ink"}`}>
              <span className="grid">
                <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-semibold">{item.text}</span>
                <span className={`col-start-1 row-start-1 ${current ? "font-semibold" : ""}`}>{item.text}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export default function HelpArticle() {
  const { slug } = useParams();
  const article = findArticle(slug);
  const main = useRef<HTMLElement>(null);
  useHashScroll(main, slug ?? "");
  const { ready, localize } = useSpravLocalize();
  const toc = article ? article.blocks.flatMap((b) => (b.type === "heading" && b.level === 2 ? [{ id: b.id, text: b.text }] : [])) : [];
  const { active, select } = useActiveHeading(main, toc.map((x) => x.id), slug ?? "");
  if (!article) return <NotFound />;

  const index = helpArticles.indexOf(article);
  const prev = helpArticles[index - 1];
  const next = helpArticles[index + 1];
  const openRoute = article.routes.find((r) => !r.includes(":"));

  return (
    <Layout>
      <Seo title={helpArticleTitle(article)} description={article.description} type="article" />
      <main ref={main} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-5xl pt-4 sm:pt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-10">
          <article data-testid="help-article" data-slug={article.slug} className="min-w-0 max-w-3xl">
            <Breadcrumbs ld items={[{ name: "Инструкция", path: "/help" }, { name: article.title, path: helpPath(article.slug) }]} className="py-1" />
            <div className="mt-3 flex items-start gap-3.5">
              <span className="mt-1 hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-text sm:flex">
                <HelpIcon name={article.icon} className="h-[22px] w-[22px]" strokeWidth={1.7} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-medium leading-tight tracking-tight text-ink sm:text-[34px]">{article.title}</h1>
                <p className="mt-2 text-[15px] text-muted sm:text-base">{article.description}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
              {article.updated && <span>{t("Обновлено {date}", { date: formatHelpDate(article.updated, getLocale()) })}</span>}
              {openRoute && (
                <Link to={openRoute} className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-panel-3">
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {t("Открыть раздел")}
                </Link>
              )}
            </div>
            {getLang() !== "ru" && (
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-ink-2">
                <Languages className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
                {t("Инструкция доступна на русском языке.")}
              </p>
            )}

            {toc.length > 1 && (
              <details data-testid="help-toc-mobile" className="group mt-5 rounded-2xl bg-panel ring-1 ring-line/70 lg:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
                  {t("Содержание")}
                  <ChevronDown className="h-4 w-4 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-2 pb-2"><Toc items={toc} active={active} onSelect={select} /></div>
              </details>
            )}

            <div className="mt-2">
              <Markdown blocks={article.blocks} />
            </div>

            <SeeAlso id="help-see-also" title={t("См. также в справочнике")} links={spravForHelp(article.slug).map((l) => { const p = ready ? SPRAV_PAGES.find((x) => x.path === l.path) : undefined; return p ? { ...l, title: localize(p).h1 } : l; })} className="mt-12" />

            <nav aria-label={t("Другие статьи")} className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
              {prev ? (
                <Link to={helpPath(prev.slug)} className="flex items-center gap-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2">
                  <ArrowLeft className="h-4 w-4 shrink-0 text-muted" />
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">{t("Предыдущая статья")}</span>
                    <span className="block truncate text-[15px] font-medium text-ink">{prev.title}</span>
                  </span>
                </Link>
              ) : <span className="hidden sm:block" />}
              {next && (
                <Link to={helpPath(next.slug)} className="flex items-center justify-end gap-3 rounded-2xl bg-panel p-4 text-right ring-1 ring-line/70 transition-colors hover:bg-panel-2">
                  <span className="min-w-0">
                    <span className="block text-xs text-muted">{t("Следующая статья")}</span>
                    <span className="block truncate text-[15px] font-medium text-ink">{next.title}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
                </Link>
              )}
            </nav>
          </article>

          {toc.length > 1 && (
            <aside className="hidden lg:block">
              <nav aria-labelledby="help-toc" data-testid="help-toc" className="sticky top-0 pt-12">
                <p id="help-toc" className="px-2.5 pb-2 text-[13px] text-muted">{t("На этой странице")}</p>
                <Toc items={toc} active={active} onSelect={select} />
              </nav>
            </aside>
          )}
        </div>
      </main>
    </Layout>
  );
}
