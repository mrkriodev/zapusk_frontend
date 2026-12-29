import { useCallback, useState, type ComponentType } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, CalendarDays } from "lucide-react";
import Layout from "../../components/Layout";
import SeeAlso from "../../components/SeeAlso";
import { helpForSprav } from "../../seo/crosslinks";
import Seo from "../../seo/Seo";
import JsonLd from "../../seo/JsonLd";
import { brandName, getLocale, t } from "../../i18n/i18n";
import { findPage, pagesOf, type CalculatorId } from "../../spravochnik/content";
import { spravLangs, useSpravLocalize } from "../../spravochnik/translations";
import { parseBlocks } from "../../spravochnik/blocks";
import { Markdown } from "../../spravochnik/markdown";
import { sectionById } from "../../spravochnik/sections";
import NotFound from "../NotFound/NotFound";
import SpravochnikIndex from "./SpravochnikIndex";
import { articleLd, crumbsFor, faqLd, langQuery } from "./ld";
import { Breadcrumbs, LabCta, ReviewBanner, RussianOnly, TranslationLoading } from "./parts";
import type { CalcProps, LabVars } from "./calculators/types";
import DeflectionCalc from "./calculators/DeflectionCalc";
import StrengthCalc from "./calculators/StrengthCalc";
import PipeCalc from "./calculators/PipeCalc";
import SectionCalc from "./calculators/SectionCalc";

// /spravochnik/:section/:slug — страница справочника. /spravochnik/:section без slug — список раздела.
// Калькуляторы в том же чанке: их разметка и результат по умолчанию попадают в пререндер.

const CALCULATORS: Record<CalculatorId, ComponentType<CalcProps>> = {
  deflection: DeflectionCalc,
  strength: StrengthCalc,
  pipe: PipeCalc,
  section: SectionCalc,
};


export default function SpravochnikPage() {
  const { section, slug } = useParams();
  if (!slug) return sectionById(section) ? <SpravochnikIndex section={section} /> : <NotFound />;
  return <Article section={section} slug={slug} />;
}

function Article({ section, slug }: { section?: string; slug: string }) {
  const found = findPage(section, slug);
  // Перевод (en/zh) — отдельный файл: пока грузится, показываем русскую статью с индикатором (status: "loading")
  const { page, status, localize, lang } = useSpravLocalize(found);
  const busy = status === "loading";
  const body = page?.body;
  const blocks = body ? parseBlocks(body) : []; // мемоизирует React Compiler
  const [vars, setVars] = useState<LabVars>([]);
  const onLabVars = useCallback((v: LabVars) => setVars(v), []);
  if (!page) return <NotFound />;
  const Calc = page.calculator ? CALCULATORS[page.calculator] : null;
  const crumbs = crumbsFor(page, lang);
  const query = langQuery(lang);
  const related = pagesOf(page.section).filter((p) => p.slug !== page.slug).map(localize);
  const updated = page.updated ? new Date(`${page.updated}T00:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" }) : "";

  return (
    <Layout>
      <Seo title={`${page.title} | ${brandName()}`} description={page.description} noindex={!page.indexable} type="article" alternates={spravLangs(page)} />
      <JsonLd id="article" data={articleLd(page, page.translated ? lang : "ru")} />
      {page.faq.length > 0 && <JsonLd id="faq" data={faqLd(page.faq)} />}
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <article data-testid="sprav-page" data-reviewed={page.reviewed} data-indexable={page.indexable} aria-busy={busy} className="mx-auto max-w-4xl pt-5 sm:pt-8">
          {!page.reviewed && <ReviewBanner className="mb-4" />}
          <Breadcrumbs ld items={crumbs} />
          <h1 className="mt-3 text-[26px] font-medium leading-tight tracking-tight text-ink text-balance sm:text-[34px]">{page.h1}</h1>
          <p className="mt-3 max-w-3xl text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">{page.description}</p>
          {updated && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
              <CalendarDays className="h-4 w-4" strokeWidth={1.8} />{t("Обновлено {date}", { date: updated })}
            </p>
          )}
          {busy ? <TranslationLoading className="mt-4" /> : !page.translated && <RussianOnly className="mt-4" />}
          <div data-testid="sprav-body" className="mt-2 [&>:not([data-wide])]:max-w-3xl">
            <Markdown blocks={blocks} directive={(name) => {
              if (name === "calculator" && Calc) return <div data-wide><Calc onLabVars={onLabVars} /></div>;
              if (name === "lab") return <LabCta page={page} vars={vars} />;
              return null;
            }} />
          </div>
          <SeeAlso id="sprav-see-also" title={t("См. также в Инструкции")} links={helpForSprav(page.path).map((l) => ({ ...l, title: t(l.title) }))} className="mt-12 max-w-3xl" />
          {related.length > 0 && (
            <nav aria-labelledby="sprav-related" className="mt-12 max-w-3xl">
              <h2 id="sprav-related" className="text-lg font-semibold tracking-tight text-ink">{t("Ещё в разделе «{section}»", { section: t(sectionById(page.section)!.title) })}</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {related.map((p) => (
                  <li key={p.slug}>
                    <Link to={p.path + (p.translated ? query : "")} className="group flex h-full items-start justify-between gap-3 rounded-xl bg-panel p-3.5 ring-1 ring-line/70 transition-colors hover:bg-panel-2">
                      <span className="text-[15px] font-medium text-ink">{p.h1}</span>
                      <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-subtle group-hover:text-accent" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </article>
      </main>
    </Layout>
  );
}
