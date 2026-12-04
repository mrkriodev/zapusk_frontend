import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, FileText, Play, ToggleLeft, ToggleRight } from "lucide-react";
import { api } from "../../../api";
import { useSession } from "../../../session";
import { canControlAgents } from "../../../agents";
import { fmtDateTime, fmtNum } from "../../../format";
import { REPORT_AGENT, RUN_STATUS, TRIGGER, runDuration, runnerErrorText, skippedLabel, type RunOut, type RunStatus, type RunnerOut } from "../../../runners";
import { Badge, Button } from "../../../components/ui";
import { AgentStatusBadge, ModeBadge } from "../common";

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const [label, tone] = RUN_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function FlagState({ r }: { r: RunnerOut }) {
  const on = r.flag.enabled;
  const Icon = on ? ToggleRight : ToggleLeft;
  return (
    <div data-testid="runner-flag" className={`flex min-w-0 items-start gap-2 rounded-xl px-3 py-2 text-sm ${on ? "bg-success-soft text-success" : "bg-panel-2 text-ink-2"}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <div className="font-medium">{on ? "Флаг включён" : "Флаг выключен — запуски пропускаются"}</div>
        <code className="block font-mono text-xs [overflow-wrap:anywhere] opacity-80">{r.flag.name}</code>
      </div>
    </div>
  );
}

/** Строка о запуске: статус, когда, как, сколько длился, итог */
export function RunLine({ run }: { run: RunOut }) {
  const dur = runDuration(run);
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <RunStatusBadge status={run.status} />
        <span className="tabular text-ink">{fmtDateTime(run.started_at)}</span>
        <span className="text-muted">· {TRIGGER[run.trigger] ?? run.trigger}</span>
        {dur && <span className="tabular text-muted">· {dur}</span>}
      </div>
      {run.summary && <p className="break-words text-ink-2">{run.summary}</p>}
      {run.status === "skipped" && run.skipped_reason && <p className="text-muted">Пропущен: {skippedLabel(run.skipped_reason)}</p>}
      {run.error && <p className="break-words text-danger">{run.error.message} <code className="font-mono text-xs opacity-80">{run.error.code}</code></p>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "danger" }) {
  return (
    <div className="min-w-0 rounded-xl bg-panel px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className={`tabular text-lg font-semibold ${tone && value > 0 ? "text-danger" : "text-ink"}`}>{fmtNum(value)}</div>
    </div>
  );
}

/** Сводка исполнителя: флаг, последний запуск, счётчики за сутки, последняя ошибка */
export function RunnerSummary({ r, link }: { r: RunnerOut; link?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <AgentStatusBadge status={r.agent_status} />
        <ModeBadge mode={r.mode} />
      </div>
      <FlagState r={r} />
      {r.token_configured === false && (
        <div data-testid="runner-token-missing" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">Токен агента не задан на сервере — запуски пропускаются</span>
        </div>
      )}
      <div>
        <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Последний запуск</div>
        {r.last_run ? <RunLine run={r.last_run} /> : <p className="text-sm text-muted">Запусков ещё не было</p>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Запусков за 24 ч" value={r.runs_24h} />
        <Stat label="Действий за 24 ч" value={r.actions_24h} />
        <Stat label="Ошибок за 24 ч" value={r.errors_24h} tone="danger" />
      </div>
      {r.last_error && (
        <div data-testid="runner-last-error" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <div className="break-words">Последняя ошибка: {r.last_error.message}</div>
            <div className="text-xs opacity-80"><code className="font-mono">{r.last_error.code}</code> · {fmtDateTime(r.last_error.at)}</div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        {r.schedule && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {r.schedule}</span>}
        {r.next_run_at && r.flag.enabled && <span className="tabular">следующий: {fmtDateTime(r.next_run_at)}</span>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {link && <Link to={`/agents/runners/${r.agent_key}`} className="text-accent-text hover:underline">История запусков</Link>}
        {r.agent_key === REPORT_AGENT && (
          <Link to={`/agents/runners/${REPORT_AGENT}/report`} className="inline-flex items-center gap-1 text-accent-text hover:underline">
            <FileText className="h-3.5 w-3.5" /> Отчёт «что добавить»
          </Link>
        )}
        <Link to={`/agents/${r.agent_key}`} className="text-accent-text hover:underline">Паспорт агента</Link>
      </div>
    </div>
  );
}

/** Ручной запуск (superadmin, agent_owner): 202 RunOut; при выключенном флаге сервер пишет skipped/flag_off */
export function RunButton({ r, onDone, size = "sm" }: { r: RunnerOut; onDone: (text: string, tone: "ok" | "warn" | "error") => void; size?: "sm" | "md" }) {
  const { me } = useSession();
  const [busy, setBusy] = useState(false);
  if (!canControlAgents(me?.roles)) return null;
  const run = async () => {
    setBusy(true);
    try {
      const res = await api<RunOut>(`/admin/agents/${encodeURIComponent(r.agent_key)}/runner/run`, { method: "POST" });
      if (res.status === "skipped") onDone(`«${r.name}»: запуск пропущен — ${skippedLabel(res.skipped_reason) ?? "причина не указана"}`, "warn");
      else onDone(`«${r.name}»: запуск начат`, "ok");
    } catch (e) {
      onDone(`«${r.name}»: ${runnerErrorText(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size={size} disabled={busy} onClick={() => void run()} aria-label={`Запустить сейчас: ${r.name}`}>
      <Play className="h-3.5 w-3.5" /> {busy ? "Запуск…" : "Запустить"}
    </Button>
  );
}

export type Notice = { text: string; tone: "ok" | "warn" | "error" };

export function NoticeBar({ n }: { n: Notice | null }) {
  if (!n) return null;
  const cls = n.tone === "ok" ? "bg-success-soft text-success" : n.tone === "warn" ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger";
  return <div role={n.tone === "error" ? "alert" : "status"} data-testid="runner-notice" className={`mb-4 rounded-xl px-4 py-2.5 text-sm ${cls}`}>{n.text}</div>;
}
