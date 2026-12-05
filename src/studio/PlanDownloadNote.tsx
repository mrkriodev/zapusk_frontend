import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { t } from "../i18n/i18n";
import DownloadPurchase from "../billing/DownloadPurchase";

/**
 * Вместо кнопки скачивания на FREE (T118, решение 41): только просмотр.
 * Тарифы v2: если задан purchase и оплата включена — кнопка «Купить за 99 ₽» за эту версию.
 */
export default function PlanDownloadNote({ compact, purchase }: {
  compact?: boolean;
  purchase?: { conversationId: string; version: number; onDownload: (format: string) => void };
}) {
  return (
    <div>
      <p data-testid="plan-download-note" className={`flex items-center justify-center gap-1.5 text-center text-muted ${compact ? "text-xs" : "rounded-full bg-panel-2 py-2.5 text-[13px]"}`}>
        <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
        <span>
          {t("На тарифе FREE — только просмотр.")}{" "}
          <Link to="/account/plan" className="font-medium text-accent-text hover:underline">{t("Скачивание — на тарифах Старт, PRO и Бюро")}</Link>
        </span>
      </p>
      {purchase && <DownloadPurchase {...purchase} compact={compact} />}
    </div>
  );
}
