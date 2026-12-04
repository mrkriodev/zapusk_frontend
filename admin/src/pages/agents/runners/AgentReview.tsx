import { AlertTriangle, Bot, CheckCircle2, Info, XCircle } from "lucide-react";
import { fmtDateTime } from "../../../format";
import type { AgentReview as Review } from "../../../runners";
import { Badge } from "../../../components/ui";

const STATUS: Record<Review["status"], [string, "success" | "warning" | "danger"]> = { ok: ["Замечаний нет", "success"], warnings: ["Есть предупреждения", "warning"], errors: ["Есть ошибки", "danger"] };
const SEV = { info: [Info, "text-muted"], warning: [AlertTriangle, "text-warning"], error: [XCircle, "text-danger"] } as const;

const fmtValue = (v: unknown) => (typeof v === "number" ? v.toLocaleString("ru-RU", { maximumFractionDigits: 3 }) : typeof v === "string" ? v : JSON.stringify(v));

/** Замечания lab_engineer к генерации (generation_report.agent_review) в карточке версии объекта */
export default function AgentReview({ review }: { review: Review }) {
  const [label, tone] = STATUS[review.status] ?? [review.status, "warning" as const];
  return (
    <div data-testid="agent-review" className="rounded-xl border border-line bg-panel p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Bot className="h-4 w-4 text-muted" />
        <span className="font-medium text-ink">Проверка агента</span>
        {review.machine_generated !== false && <Badge tone="neutral">машинный комментарий</Badge>}
        <Badge tone={tone}>{label}</Badge>
        <span className="text-xs text-muted">{review.agent} · {fmtDateTime(review.at)}</span>
      </div>
      {review.comment && <p className="mt-2 break-words text-sm text-ink-2" data-testid="agent-review-comment"><span className="text-xs text-muted">Комментарий модели, может дойти до пользователя: </span>{review.comment}</p>}
      {review.notes.length === 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Агент не нашёл проблем в этой версии</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {review.notes.map((n, i) => {
            const [Icon, cls] = SEV[n.severity] ?? SEV.info;
            const vals = n.values ? Object.entries(n.values) : [];
            return (
              <li key={`${n.code}-${i}`} className="flex items-start gap-2 text-sm">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} />
                <div className="min-w-0">
                  <div className="break-words text-ink">{n.message}</div>
                  <div className="text-xs text-muted [overflow-wrap:anywhere]">
                    <code className="font-mono">{n.code}</code>
                    {vals.map(([k, v]) => <span key={k}> · {k}: <span className="tabular text-ink-2">{fmtValue(v)}</span></span>)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
