import { CheckCircle2, Clock, EyeOff, PenLine, XCircle } from "lucide-react";
import type { Listing, ListingFieldKey } from "../../../types/apiTypes/ListingTypes";
import { editDeclined, hasPendingEdit } from "../../../modelplace/listingStatus";
import { getLocale, t } from "../../../i18n/i18n";

const FIELD: Record<ListingFieldKey, string> = {
  title: "Название",
  description: "Описание",
  license: "Лицензия",
  price: "Цена",
  preview: "Превью",
  category: "Категория",
  summary: "Краткое описание",
  tags: "Теги",
  tech_specs: "Характеристики",
  distribution: "Условия распространения",
};

type Tone = "warning" | "success" | "danger" | "neutral";

function statusOf(l: Listing): { label: string; tone: Tone; Icon: typeof Clock } {
  if (l.status === "pending") return { label: l.published ? t("Правка на проверке") : t("На проверке в Моделплейсе"), tone: "warning", Icon: Clock };
  if (l.status === "changes_requested") return { label: l.published ? t("Правку нужно доработать") : t("Нужна доработка"), tone: "warning", Icon: PenLine };
  if (l.status === "rejected") return { label: t("Заявка отклонена"), tone: "danger", Icon: XCircle };
  if (l.status === "published") return { label: t("Опубликована в Моделплейсе"), tone: "success", Icon: CheckCircle2 };
  if (l.status === "unpublished" || l.status === "hidden_claim") return { label: t("Снята с публикации"), tone: "neutral", Icon: EyeOff };
  return { label: t("Заявка отозвана"), tone: "neutral", Icon: EyeOff };
}

const TONE: Record<Tone, string> = {
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-panel-2 text-muted",
};

export function ListingStatusBadge({ listing, className = "" }: { listing: Listing; className?: string }) {
  const { label, tone, Icon } = statusOf(listing);
  return (
    <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${TONE[tone]} ${className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
      <span className="truncate">{label}</span>
    </span>
  );
}

const fmtDate = (v: string) => new Date(v).toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric" });

/** Блок под карточкой объекта: срок проверки или решение модератора с причинами и комментариями. */
export default function ListingStatus({ listing: l }: { listing: Listing }) {
  const d = l.last_decision;
  const showDecision = !!d && d.decision !== "export_review" && (l.status === "changes_requested" || l.status === "rejected" || editDeclined(l));
  const comments = d?.field_comments ? (Object.entries(d.field_comments) as [ListingFieldKey, string][]).filter(([, v]) => v?.trim()) : [];

  return (
    <div className="mb-3 space-y-2 px-1 text-xs">
      {l.status === "pending" && (
        <p className="leading-relaxed text-muted">
          {hasPendingEdit(l) ? t("В каталоге остаётся опубликованная версия до решения модератора.") + " " : ""}
          {l.due_at ? t("Проверка — до {date}.", { date: fmtDate(l.due_at) }) : t("Проверка занимает до 3 рабочих дней.")}
        </p>
      )}
      {l.status === "published" && !editDeclined(l) && (
        <p className="leading-relaxed text-muted">{t("Модель «{title}» доступна в каталоге.", { title: (l.published ?? l.current).title })}</p>
      )}
      {l.status === "unpublished" && (
        <div className="rounded-xl bg-panel-2 px-3 py-2.5 leading-relaxed">
          <p className="font-medium text-ink">{t("Модель снята с каталога администратором")}</p>
          {l.unpublish_reason?.text && <p className="mt-1 text-ink-2"><span className="text-muted">{t("Причина:")}</span> {l.unpublish_reason.text}</p>}
          {l.unpublish_comment && <p className="mt-1 text-ink-2"><span className="text-muted">{t("Комментарий:")}</span> {l.unpublish_comment}</p>}
          <p className="mt-1 text-muted">{t("Исправьте карточку и отправьте её на проверку ещё раз.")}{l.unpublished_at ? ` · ${fmtDate(l.unpublished_at)}` : ""}</p>
        </div>
      )}
      {showDecision && d && (
        <div className={`rounded-xl px-3 py-2.5 leading-relaxed ${d.decision === "reject" ? "bg-danger-soft/60" : "bg-warning-soft/60"}`}>
          <p className="font-medium text-ink">
            {editDeclined(l)
              ? d.decision === "reject" ? t("Правка отклонена, в каталоге прежняя версия") : t("Правку вернули на доработку")
              : d.decision === "reject" ? t("Причина отклонения") : t("Что исправить")}
          </p>
          {d.reasons.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-ink-2">
              {d.reasons.map((r) => (
                <li key={r.code}>• {r.text}</li>
              ))}
            </ul>
          )}
          {comments.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-ink-2">
              {comments.map(([k, v]) => (
                <li key={k}>
                  <span className="text-muted">{t(FIELD[k] ?? k)}:</span> {v}
                </li>
              ))}
            </ul>
          )}
          {d.comment && <p className="mt-1.5 text-ink-2"><span className="text-muted">{t("Комментарий модератора:")}</span> {d.comment}</p>}
          <p className="mt-1 text-muted">{fmtDate(d.decided_at)}</p>
        </div>
      )}
    </div>
  );
}
