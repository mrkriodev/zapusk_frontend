import { useEffect } from "react";
import { FlaskConical } from "lucide-react";
import { t } from "../i18n/i18n";

type Props = {
  title: string;
  /** detail.message и detail.research.message из 409 research_confirmation_required — на русском, только в ru */
  notes: string[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** C6: 409 research_confirmation_required — модель в статусе «исследование»; отправка — после явного подтверждения */
export default function ResearchConfirmModal({ title, notes, busy, onCancel, onConfirm }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={busy ? undefined : onCancel} />
      <div role="alertdialog" aria-modal="true" aria-labelledby="research-confirm-title" aria-describedby="research-confirm-text"
        className="relative w-full max-w-md rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-warning-soft">
          <FlaskConical className="h-5 w-5 text-warning" strokeWidth={1.8} />
        </div>
        <h2 id="research-confirm-title" className="mb-2 text-xl font-medium tracking-tight text-ink">{t("Отправить исследовательскую модель?")}</h2>
        <div id="research-confirm-text" className="mb-6 space-y-2 text-sm leading-relaxed text-muted">
          <p>{t("Модель «{title}» построена в режиме исследования: класс изделия не подтверждён. Фабрика получит её с этой пометкой.", { title })}</p>
          {notes.map((note) => <p key={note} className="rounded-xl bg-panel-2 px-3 py-2 text-ink-2">{note}</p>)}
          <p>{t("Подтверждение записывается в журнал объекта.")}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">
            {t("Отмена")}
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} autoFocus className="flex-1 rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-60">
            {busy ? t("Отправка…") : t("Подтверждаю, отправить")}
          </button>
        </div>
      </div>
    </div>
  );
}
