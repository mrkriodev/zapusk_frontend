import { FilePen } from "lucide-react";
import { t } from "../../i18n/i18n";
import { LEGAL_DOCS_DRAFT } from "../../constants/legal";

/** Плашка «Проект документа» (аудит S1); управляется флагом LEGAL_DOCS_DRAFT */
export default function DraftNote({ many = false, className = "" }: { many?: boolean; className?: string }) {
  if (!LEGAL_DOCS_DRAFT) return null;
  return (
    <div role="note" className={`flex items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-3 text-sm text-ink-2 ring-1 ring-warning/30 ${className}`}>
      <FilePen className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} />
      <span>
        <span className="font-medium text-ink">{t(many ? "Проекты документов." : "Проект документа.")}</span>{" "}
        {t(many ? "Тексты ещё не окончательные и могут измениться до публикации финальных редакций." : "Текст ещё не окончательный и может измениться до публикации финальной редакции.")}
      </span>
    </div>
  );
}
