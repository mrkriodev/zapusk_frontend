import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Atom, Languages, Loader2, MessageSquareText, ShieldAlert } from "lucide-react";
import { getLang, t } from "../../i18n/i18n";
import type { SpravPage } from "../../spravochnik/content";
import type { LabVars } from "./calculators/types";
import { Inline } from "../../spravochnik/markdown";
import { fillPrompt } from "./ld";

/** Плашка на страницах, которые ещё не смотрел инженер (reviewed: false): что сверено и что проверить самому */
export function ReviewBanner({ className = "" }: { className?: string }) {
  return (
    <div role="note" data-testid="sprav-review-banner" className={`flex items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-3 text-sm text-ink-2 ring-1 ring-warning/30 ${className}`}>
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} />
      <span>
        <span className="font-medium text-ink">{t("Справочный материал.")}</span>{" "}
        {t("Источники указаны в статье. Перед применением в проекте проверьте значения и формулы по действующим нормам.")}
      </span>
    </div>
  );
}

/** На en/zh, если перевода страницы (или части страниц списка) ещё нет: материал показан по-русски */
export function RussianOnly({ className = "" }: { className?: string }) {
  if (getLang() === "ru") return null;
  return (
    <p data-testid="sprav-russian-only" className={`flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-ink-2 ${className}`}>
      <Languages className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
      {t("Материалы справочника доступны на русском языке.")}
    </p>
  );
}

/** Перевод статьи ещё загружается: русский текст пререндера остаётся на месте, сверху — индикатор */
export function TranslationLoading({ className = "" }: { className?: string }) {
  return (
    <p data-testid="sprav-loading" role="status" className={`flex items-center gap-2 rounded-xl bg-panel px-3 py-2.5 text-sm text-ink-2 ring-1 ring-line/70 ${className}`}>
      <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-accent motion-reduce:animate-none" strokeWidth={1.8} />
      {t("Загружаем перевод…")}
    </p>
  );
}

/** Цепочка — общий компонент (src/components/Breadcrumbs): тот же вид на /help/* и /legal/* */
export { default as Breadcrumbs } from "../../components/Breadcrumbs";

const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-3";
const fieldCls = "w-full min-w-0 rounded-xl bg-card px-3 py-2.5 text-[15px] leading-relaxed text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent";

/** Блок «Посчитать в Лаборатории»: готовый запрос и вопрос ИИ-инженеру попадают в строку ввода Лаборатории */
export function LabCta({ page, vars }: { page: SpravPage; vars: LabVars }) {
  const navigate = useNavigate();
  const filled = fillPrompt(page.labPrompt, vars);
  const [edited, setEdited] = useState<string | null>(null);
  const [ask, setAsk] = useState(page.ask);
  const prompt = edited ?? filled;
  const go = (prefill: string) => navigate("/lab", { state: { prefill: prefill.trim() } });
  return (
    <section data-testid="sprav-lab" aria-labelledby="sprav-lab-title" className="mt-10 rounded-2xl bg-panel p-4 ring-1 ring-line/70 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text"><Atom className="h-5 w-5" strokeWidth={1.7} /></span>
        <h2 id="sprav-lab-title" className="text-lg font-semibold tracking-tight text-ink sm:text-xl">{t("Посчитать в Лаборатории ЗАПУСК")}</h2>
      </div>
      {page.labPrompt && <>
        <p className="mt-3 text-sm text-muted">{t("ИИ-инженер посчитает сложный случай и покажет все шаги. Готовый запрос — его можно поправить:")}</p>
        <textarea data-testid="sprav-lab-prompt" value={prompt} onChange={(e) => setEdited(e.target.value)} rows={3} className={`mt-2 ${fieldCls} resize-y`} aria-label={t("Запрос в Лабораторию")} />
        {page.labNote && <p className="mt-2 text-sm text-ink-2"><Inline text={page.labNote} /></p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" data-testid="sprav-lab-go" className={primary} onClick={() => go(prompt)}><Atom className="h-4 w-4" strokeWidth={1.8} />{t("Посчитать в Лаборатории")}</button>
          {edited !== null && edited !== filled && <button type="button" className={secondary} onClick={() => setEdited(null)}>{t("Вернуть запрос")}</button>}
        </div>
      </>}
      {page.ask && (
        <form className="mt-5 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) go(ask); }}>
          <label htmlFor="sprav-ask" className="block text-sm font-medium text-ink">{t("Спросить ИИ-инженера")}</label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input id="sprav-ask" data-testid="sprav-ask" value={ask} onChange={(e) => setAsk(e.target.value)} className={fieldCls} />
            <button type="submit" data-testid="sprav-ask-go" className={`${secondary} shrink-0`}><MessageSquareText className="h-4 w-4" strokeWidth={1.8} />{t("Спросить")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
