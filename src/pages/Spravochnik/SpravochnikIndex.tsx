import { Link } from "react-router-dom";
import { ArrowRight, BookOpenText, Calculator } from "lucide-react";
import Layout from "../../components/Layout";
import Seo from "../../seo/Seo";
import JsonLd from "../../seo/JsonLd";
import { brandName, getLang, t } from "../../i18n/i18n";
import { pagesOf, SPRAV_PAGES } from "../../spravochnik/content";
import { SECTIONS, sectionById } from "../../spravochnik/sections";
import { hubName, langQuery, SITE, type Crumb } from "./ld";
import { useSpravLocalize } from "../../spravochnik/translations";
import { Breadcrumbs, ReviewBanner, RussianOnly } from "./parts";

// /spravochnik — главная справочника: разделы и страницы. /spravochnik/:section — то же для одного раздела.
// Заголовки совпадают со scripts/spravochnik-pages.mjs (пререндер сверяет <title>).
// Главная открыта для индексации всегда (canonical на себя, hreflang ru/en/zh); списки разделов — «noindex, follow»:
// сами не в выдаче, ссылки на статьи с них обходятся. Плашка «проходит инженерную проверку» — по reviewed, к индексации не относится.

const HUB_DESCRIPTION = "Инженерный справочник ЗАПУСК: калькуляторы прогиба и прочности балки, потерь давления, момента инерции; свойства материалов, формулы и марки сталей.";

export default function SpravochnikIndex({ section }: { section?: string }) {
  const one = sectionById(section);
  const list = one ? [one] : SECTIONS;
  const { localize, lang } = useSpravLocalize();
  const query = langQuery(lang);
  const crumbs: Crumb[] = [{ name: "Справочник", path: `/spravochnik${query}` }, ...(one ? [{ name: one.title, path: `/spravochnik/${one.id}${query}` }] : [])];
  const pages = SPRAV_PAGES.map(localize);
  const untranslated = pages.some((p) => !p.translated && (!one || p.section === one.id));
  const unreviewed = SPRAV_PAGES.some((p) => !p.reviewed && (!one || p.section === one.id));
  // На ru — SEO-заголовки для поиска (как в пререндере, scripts/spravochnik-pages.mjs); на en/zh — переведённые
  // название и описание, как у других разделов (PageMeta): «Раздел — ZAPUSK». Статьи — переведённые (content-en, content-zh).
  const ru = getLang() === "ru";
  const title = ru
    ? one ? `${one.title} — инженерный справочник | ${brandName()}` : `Инженерный справочник: расчёты, свойства, формулы, материалы | ${brandName()}`
    : one ? `${t(one.title)} — ${t("Справочник")} — ${brandName()}` : `${t("Инженерный справочник")} — ${brandName()}`;
  const description = t(one ? one.description : HUB_DESCRIPTION);
  return (
    <Layout>
      <Seo title={title} description={description} noindex={one ? "follow" : false} alternates />
      {!one && <JsonLd id="collection" data={{
        "@context": "https://schema.org", "@type": "CollectionPage", name: hubName(lang), url: `${SITE}/spravochnik${query}`, inLanguage: lang,
        hasPart: pages.filter((p) => p.indexable).map((p) => ({ "@type": "Article", headline: p.h1, url: SITE + p.path + (p.translated ? query : "") })),
      }} />}
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div data-testid="sprav-index" className="mx-auto max-w-5xl pt-5 sm:pt-8">
          {unreviewed && <ReviewBanner className="mb-4" />}
          {one && <Breadcrumbs ld items={crumbs} />}
          {!one && (
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
              <BookOpenText className="h-[22px] w-[22px]" strokeWidth={1.7} />
            </span>
          )}
          <h1 className="mt-4 text-[28px] font-medium leading-tight tracking-tight text-ink text-balance sm:text-[36px]">{one ? t(one.title) : t("Инженерный справочник")}</h1>
          <p className="mt-3 max-w-3xl text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">
            {one ? t(one.description) : t("Формулы, свойства материалов и калькуляторы с примерами расчёта. Сложные случаи — в Лаборатории ЗАПУСК.")}
          </p>
          {untranslated && <RussianOnly className="mt-4" />}
          {list.map((s) => (
            <section key={s.id} aria-labelledby={`sec-${s.id}`} className="mt-8">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id={`sec-${s.id}`} className="text-[20px] font-medium tracking-tight text-ink">
                  {one ? t("Материалы раздела") : <Link to={`/spravochnik/${s.id}${query}`} className="hover:underline">{t(s.title)}</Link>}
                </h2>
              </div>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2" data-testid={`sprav-section-${s.id}`}>
                {pagesOf(s.id).map(localize).map((p) => (
                  <li key={p.slug}>
                    <Link to={p.path + (p.translated ? query : "")} className="group flex h-full items-start gap-3.5 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 sm:p-5">
                      {p.calculator && (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-accent ring-1 ring-line/70" title={t("Есть калькулятор")}>
                          <Calculator className="h-[18px] w-[18px]" strokeWidth={1.7} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium text-ink">{p.h1}</span>
                        <span className="mt-1 block text-sm leading-snug text-muted">{p.description}</span>
                      </span>
                      <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </Layout>
  );
}
