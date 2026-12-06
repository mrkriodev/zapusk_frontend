import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { skipToken } from "@reduxjs/toolkit/query/react";
import {
  ArrowRight, Atom, Brain, Building2, Check, Copy, Factory, FileText, Globe, Mail, Store, UserRound, type LucideIcon,
} from "lucide-react";
import Layout from "../../components/Layout";
import { getLang, getLocale, t } from "../../i18n/i18n";
import { useGetKnowledgeStatsQuery } from "../../api/repository/KnowledgeApi";
import JsonLd from "../../seo/JsonLd";
import { COMPANY, REQUISITES, organizationLd, requisitesText } from "../../company/company";

// /about — «О компании»: что делает платформа, модули, руководство, контакты и реквизиты АО «ЗАПУСК».
// Цифры ядра знаний — из публичного GET /knowledge/stats в браузере (как на /knowledge); при пререндере и без ответа — без чисел.

type Module = { path: string; title: string; text: string; icon: LucideIcon };

const MODULES: Module[] = [
  { path: "/", title: "Лаборатория", icon: Atom,
    text: "Диалог с ИИ-инженером: спецификация детали, генерация CAD-модели, отчёт и прочностной расчёт." },
  { path: "/modelplace", title: "Моделплейс", icon: Store,
    text: "Каталог инженерных 3D-моделей: поиск готовых деталей, публикация своих моделей и запрос лицензии." },
  { path: "/factory", title: "Фабрика", icon: Factory,
    text: "Изготовление деталей на производствах-партнёрах. Сейчас открыто подключение производств." },
  { path: "/knowledge", title: "Ядро знаний", icon: Brain,
    text: "Инженерная база по CAD/CAE, SLM-печати, тепловым, гидравлическим и прочностным расчётам — на неё опирается ИИ-инженер." },
];

const isPrerender = () => typeof window !== "undefined" && !!window.__PRERENDER__;

function KnowledgeNumbers() {
  const [prerender] = useState(isPrerender);
  const { data, isError } = useGetKnowledgeStatsQuery(prerender ? skipToken : undefined);
  if (prerender || isError || !data || data.status === "unavailable" || !data.sources_total) return null;
  const n = (v: number) => v.toLocaleString(getLocale());
  return (
    <p data-testid="about-knowledge-stats" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      <span><span className="font-medium text-ink">{n(data.sources_total)}</span> {t("источников")}</span>
      {data.points_total > 0 && <span><span className="font-medium text-ink">{n(data.points_total)}</span> {t("фрагментов в индексе")}</span>}
    </p>
  );
}

function CopyRequisites() {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const id = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(id);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(requisitesText());
      setState("done");
    } catch {
      setState("fail");
    }
  };
  return (
    <button type="button" onClick={copy} data-testid="about-copy"
      className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
      {state === "done" ? <Check className="h-4 w-4" strokeWidth={2} /> : <Copy className="h-4 w-4" strokeWidth={1.8} />}
      <span aria-live="polite">{state === "done" ? t("Реквизиты скопированы") : state === "fail" ? t("Не удалось скопировать") : t("Скопировать реквизиты")}</span>
    </button>
  );
}

const card = "rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:p-6";

export default function AboutPage() {
  const ru = getLang() === "ru";
  return (
    <Layout>
      <JsonLd id="organization" data={organizationLd()} />
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div data-testid="about-page" className="mx-auto max-w-5xl pt-6 sm:pt-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
            <Building2 className="h-[22px] w-[22px]" strokeWidth={1.7} />
          </span>
          <h1 className="mt-4 text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[36px]">{t("О компании")}</h1>
          <p className="mt-3 max-w-3xl text-[17px] leading-relaxed text-ink sm:text-lg">
            {t("{company} — «Инженерная ИИ платформа».", { company: COMPANY.legalName })}{" "}
            {t("ИИ-инженер ведёт от запроса в чате до CAD-модели, расчёта и производства.")}
          </p>
          <p className="mt-2 max-w-3xl text-[15px] text-muted">
            {t("Опишите деталь своими словами — ИИ-инженер уточнит параметры, соберёт спецификацию, построит CAD-модель и проверит её расчётом. Готовую модель можно скачать или опубликовать на Моделплейсе.")}
          </p>

          <section aria-labelledby="about-modules" className="mt-10">
            <h2 id="about-modules" className="text-[20px] font-medium tracking-tight text-ink">{t("Модули платформы")}</h2>
            <ul data-testid="about-modules" className="mt-3 grid gap-3 sm:grid-cols-2">
              {MODULES.map((m) => (
                <li key={m.path}>
                  <Link to={m.path} className="group flex h-full items-start gap-3.5 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 sm:p-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-accent ring-1 ring-line/70">
                      <m.icon className="h-5 w-5" strokeWidth={1.7} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-ink">{t(m.title)}</span>
                      <span className="mt-1 block text-sm leading-snug text-muted">{t(m.text)}</span>
                      {m.path === "/knowledge" && <KnowledgeNumbers />}
                    </span>
                    <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <div className="mt-10 grid gap-3 md:grid-cols-2">
            <section aria-labelledby="about-team" className={card}>
              <h2 id="about-team" className="text-lg font-semibold tracking-tight text-ink">{t("Руководство")}</h2>
              <p className="mt-3 flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card text-ink-2 ring-1 ring-line/70">
                  <UserRound className="h-5 w-5" strokeWidth={1.7} />
                </span>
                <span className="min-w-0">
                  <span data-testid="about-ceo" className="block text-[15px] font-medium text-ink">{ru ? COMPANY.ceo : t("Игорь Николаевич Лоскутов")}</span>
                  <span className="block text-sm text-muted">{t("Генеральный директор")}</span>
                </span>
              </p>
            </section>
            <section aria-labelledby="about-contacts" className={card}>
              <h2 id="about-contacts" className="text-lg font-semibold tracking-tight text-ink">{t("Контакты")}</h2>
              <ul className="mt-3 space-y-2 text-[15px]">
                <li className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
                  <a href={`mailto:${COMPANY.email}`} data-testid="about-email" className="text-accent-text hover:underline">{COMPANY.email}</a>
                </li>
                <li className="flex items-center gap-2.5">
                  <Globe className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
                  <a href={COMPANY.url} className="text-accent-text hover:underline">{COMPANY.site}</a>
                </li>
              </ul>
            </section>
          </div>

          <section data-testid="about-requisites" aria-labelledby="about-req" className={`mt-3 ${card}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="about-req" className="text-lg font-semibold tracking-tight text-ink">{t("Реквизиты")}</h2>
              <CopyRequisites />
            </div>
            {!ru && <p className="mt-2 text-sm text-muted">{t("Реквизиты приведены на русском языке, как в учредительных документах.")}</p>}
            <dl className="mt-4 divide-y divide-line">
              {REQUISITES.map((r) => (
                <div key={r.label} className="grid gap-0.5 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm text-muted">{t(r.label)}</dt>
                  <dd className="min-w-0 text-[15px] text-ink [overflow-wrap:anywhere]">{r.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="about-legal" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-5 ring-1 ring-line/70 sm:p-6">
            <span className="flex min-w-0 items-start gap-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
              <span className="min-w-0">
                <h2 id="about-legal" className="text-[15px] font-medium text-ink">{t("Юридические документы")}</h2>
                <span className="mt-0.5 block text-sm text-muted">{t("Пользовательское соглашение, лицензионные условия, политики и согласие на обработку данных.")}</span>
              </span>
            </span>
            <Link to="/legal" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3">
              {t("Открыть документы")}<ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </Link>
          </section>
        </div>
      </main>
    </Layout>
  );
}
