import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { t } from "../i18n/i18n";

/** Вместо кнопки скачивания на FREE (T118, решение 41): только просмотр. */
export default function PlanDownloadNote({ compact }: { compact?: boolean }) {
  return (
    <p data-testid="plan-download-note" className={`flex items-center justify-center gap-1.5 text-center text-muted ${compact ? "text-xs" : "rounded-full bg-panel-2 py-2.5 text-[13px]"}`}>
      <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
      <span>
        {t("На тарифе FREE — только просмотр.")}{" "}
        <Link to="/account/plan" className="font-medium text-accent-text hover:underline">{t("Скачивание — на MIN, PRO и MAX")}</Link>
      </span>
    </p>
  );
}
