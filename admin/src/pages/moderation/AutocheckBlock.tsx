import { useState } from "react";
import { CircleCheck, CircleHelp, OctagonAlert, RotateCw, ScanSearch } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import type { ListingCheck, ListingDetail } from "../../types";
import { AUTOCHECK_LEVEL, CHECK_LABEL, EXPORT_CLASSES, FIELD_LABEL, dictionaryLabel, maxLevel } from "../../moderation";
import { fmtDateTime } from "../../format";
import ReasonModal from "../../components/ReasonModal";
import DataView from "../../components/DataView";
import { Badge, Button, Card } from "../../components/ui";

const ORDER: Record<string, number> = { stop: 0, doubt: 1, clean: 2 };
const ICON = { stop: OctagonAlert, doubt: CircleHelp, clean: CircleCheck } as const;
const ICON_COLOR = { stop: "text-danger", doubt: "text-warning", clean: "text-success" } as const;

const MISSING_LABEL: Record<string, string> = { material: "Материал", stl: "STL-модель", params: "Параметры" };

type Match = { term?: string; field?: string; dictionary?: string; lang?: string };
type DupMatch = { listing_id: string; title?: string; status?: string; version?: number; max_diff_pct?: number };

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Известные поля details показываем по-человечески, остальное — таблицей ключ/значение. */
function Details({ c }: { c: ListingCheck }) {
  const d = (c.details ?? {}) as Record<string, unknown>;
  const missing = asArray(d.missing).map(str).filter(Boolean);
  const raw = [...asArray(d.hits ?? d.matches ?? d.terms), ...asArray(d.param_hits)].map((m) => (typeof m === "string" ? ({ term: m } as Match & Partial<DupMatch>) : (m as Match & Partial<DupMatch>)));
  const matches = raw.filter((m) => m.term);
  const dups = raw.filter((m) => !m.term && !!m.listing_id) as DupMatch[];
  const hint = str(d.class_hint ?? d.export_class_hint ?? d.hint_class);
  const params = asArray(d.params).map(str).filter(Boolean);
  const note = str(d.note) || (d.skipped === true ? "Подпись формы не посчитана — сравнение по форме пропущено." : "");
  const known = new Set(["missing", "matches", "terms", "class_hint", "export_class_hint", "hint_class", "params", "note", "similar", "listing_ids", "hits", "skipped", "lrd", "lrd_priority", "param_hits"]);
  const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !known.has(k)));
  return (
    <div className="mt-1.5 space-y-1.5 text-[13px] text-ink-2 empty:hidden">
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span>Не хватает:</span>
          {missing.map((m) => (
            <Badge key={m} tone="warning">{FIELD_LABEL[m] ?? MISSING_LABEL[m] ?? m}</Badge>
          ))}
        </div>
      )}
      {matches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span>Совпадения:</span>
          {matches.map((m, i) => (
            <span key={`${m.term}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink" title={m.dictionary ? `Словарь: ${dictionaryLabel(m.dictionary)}` : undefined}>
              «{m.term}»{m.field && <span className="text-muted">· {FIELD_LABEL[m.field] ?? m.field}</span>}
            </span>
          ))}
        </div>
      )}
      {dups.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span>Совпадает с:</span>
          {dups.map((m) => (
            <Link key={m.listing_id} to={`/moderation/${m.listing_id}`} className="inline-flex max-w-full items-center rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink hover:text-accent-text">
              <span className="truncate">{m.title || m.listing_id}</span>
              {typeof m.version === "number" && <span className="ml-1 text-muted">v{m.version}</span>}
              {typeof m.max_diff_pct === "number" && <span className="ml-1 text-muted">до {m.max_diff_pct.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} %</span>}
            </Link>
          ))}
        </div>
      )}
      {d.lrd_priority === true && <div><Badge tone="warning">ЖРД</Badge> <span className="text-muted">параметры ЖРД — заявка поднята в очереди</span></div>}
      {params.length > 0 && <div>Параметры: <span className="font-mono text-xs">{params.join(", ")}</span></div>}
      {hint && <div>Подсказка экспортного класса: <b className="font-medium text-ink">{EXPORT_CLASSES.find((x) => x.id === hint)?.label ?? hint}</b></div>}
      {note && <div className="text-muted">{note}</div>}
      {Object.keys(rest).length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted hover:text-ink">Подробности</summary>
          <div className="mt-1.5"><DataView data={rest} /></div>
        </details>
      )}
    </div>
  );
}

export default function AutocheckBlock({ l, canRecheck, onDone }: { l: ListingDetail; canRecheck: boolean; onDone: (msg: string) => void }) {
  const [ask, setAsk] = useState(false);
  const checks = [...(l.checks ?? [])].sort((a, b) => (ORDER[a.level] ?? 3) - (ORDER[b.level] ?? 3));
  const level = l.autocheck_level ?? maxLevel(checks.map((c) => c.level));
  const at = checks.map((c) => c.created_at).filter(Boolean).sort().at(-1);
  const [label, tone] = level ? AUTOCHECK_LEVEL[level] : ["не проверялась", "neutral" as const];

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <ScanSearch className="h-4 w-4 text-muted" /> Автопроверка <Badge tone={tone}>{label}</Badge>
        </span>
      }
      actions={
        canRecheck && (
          <Button size="sm" onClick={() => setAsk(true)}>
            <RotateCw className="h-3.5 w-3.5" /> Проверить заново
          </Button>
        )
      }
    >
      {checks.length === 0 ? (
        <p className="text-sm text-muted">Результатов автопроверки нет — заявка подана до её включения. Запустите проверку заново.</p>
      ) : (
        <ul className="divide-y divide-line">
          {checks.map((c) => {
            const Icon = ICON[c.level] ?? CircleHelp;
            return (
              <li key={c.code} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ICON_COLOR[c.level] ?? "text-muted"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-medium text-ink">{CHECK_LABEL[c.code] ?? c.code}</span>
                    <span className="font-mono text-[11px] text-subtle">{c.code}</span>
                    <span className="sr-only">{AUTOCHECK_LEVEL[c.level]?.[0]}</span>
                  </div>
                  {c.message && <p className="mt-0.5 break-words text-[13px] leading-relaxed text-ink-2">{c.message}</p>}
                  <Details c={c} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">
        Проверка идёт в своём контуре по словарям и геометрии, без внешних сервисов. Она только подсказывает: решение принимает человек.
        {at ? ` Проверено ${fmtDateTime(at)}.` : ""}
      </p>
      {ask && (
        <ReasonModal
          title="Проверить заново"
          description="Автопроверка текущей ревизии запустится ещё раз — например, после изменения словарей. Действие пишется в журнал."
          confirmLabel="Проверить"
          onClose={() => setAsk(false)}
          onSubmit={async (reason) => {
            await api(`/admin/moderation/listings/${encodeURIComponent(l.id)}/recheck`, { method: "POST", body: { reason } });
            onDone("Автопроверка выполнена заново");
          }}
        />
      )}
    </Card>
  );
}
