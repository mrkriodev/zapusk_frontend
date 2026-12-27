import { FlaskConical } from "lucide-react";
import { t } from "../i18n/i18n";
import ConfirmDialog from "../components/ConfirmDialog";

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
  return (
    <ConfirmDialog
      title={t("Отправить исследовательскую модель?")}
      icon={<FlaskConical className="h-5 w-5 text-warning" strokeWidth={1.8} />}
      iconBg="bg-warning-soft"
      confirmLabel={t("Подтверждаю, отправить")}
      busyLabel={t("Отправка…")}
      busy={busy}
      tone="accent"
      focus="confirm"
      maxWidth="max-w-md"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <p>{t("Модель «{title}» построена в режиме исследования: класс изделия не подтверждён. Фабрика получит её с этой пометкой.", { title })}</p>
      {notes.map((note) => <p key={note} className="rounded-xl bg-panel-2 px-3 py-2 text-ink-2">{note}</p>)}
      <p>{t("Подтверждение записывается в журнал объекта.")}</p>
    </ConfirmDialog>
  );
}
