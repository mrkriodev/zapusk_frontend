import { FileWarning, X } from "lucide-react";
import { t } from "../i18n/i18n";
import { CAD_NAME, CAD_STEPS, CAD_SYSTEMS, type CadSystem } from "./formats";

type Props = { name: string; cad: CadSystem; drawing: boolean; onClose: () => void };

/** Закрытый формат САПР: как сохранить в STEP (модель) и PDF (чертёж) в этой САПР, плюс остальные САПР под катом */
export default function ClosedFormatHint({ name, cad, drawing, onClose }: Props) {
  const steps = CAD_STEPS[cad];
  const others = CAD_SYSTEMS.filter((item) => item !== cad);
  return (
    <section data-closed-hint={cad} aria-live="polite" className="rounded-2xl bg-warning-soft p-4 text-sm ring-1 ring-warning/40">
      <div className="flex items-start gap-3">
        <FileWarning aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.8} />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium text-ink [overflow-wrap:anywhere]">
            {t("«{name}» — закрытый формат {cad}", { name, cad: t(CAD_NAME[cad]) })}
          </h3>
          <p className="mt-1 text-ink-2">
            {drawing
              ? t("Без самой САПР такой чертёж не прочитать. Сохраните его в PDF, а модель — в STEP, и загрузите их.")
              : t("Без самой САПР такую модель не прочитать. Сохраните её в STEP, а чертёж — в PDF, и загрузите их.")}
          </p>
          <ul className="mt-2 space-y-1 text-ink">
            <li><span className="font-medium">STEP:</span> {t(steps.step)}</li>
            <li><span className="font-medium">PDF:</span> {t(steps.pdf)}</li>
          </ul>
          <details className="mt-3">
            <summary className="cursor-pointer text-[13px] font-medium text-accent-text">{t("Как сохранить в других САПР")}</summary>
            <dl className="mt-2 grid gap-2 text-[13px] sm:grid-cols-2">
              {others.map((item) => (
                <div key={item} className="rounded-xl bg-card/70 px-3 py-2 ring-1 ring-line/60">
                  <dt className="font-medium text-ink">{t(CAD_NAME[item])}</dt>
                  <dd className="mt-0.5 text-ink-2">STEP: {t(CAD_STEPS[item].step)}</dd>
                  <dd className="text-ink-2">PDF: {t(CAD_STEPS[item].pdf)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
        <button type="button" onClick={onClose} aria-label={t("Скрыть подсказку")}
          className="-m-1 rounded-full p-1 text-muted transition-colors hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
