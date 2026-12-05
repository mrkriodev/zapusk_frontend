import { useState } from "react";
import { NavLink } from "react-router-dom";
import { Pause, Play, Square } from "lucide-react";
import { api } from "../../api";
import { apiErrorText, MODE, RESULT, STATUS, type ActionResult, type Agent, type AgentMode, type AgentStatus } from "../../agents";
import ReasonModal from "../../components/ReasonModal";
import { Badge, Button } from "../../components/ui";

export function AgentsTabs() {
  const tabs: [string, string, boolean?][] = [
    ["/agents", "Агенты", true],
    ["/agents/log", "Журнал действий"],
    ["/agents/review", "Разметка выборки"],
    ["/agents/runners", "Запуски"],
  ];
  return (
    <nav aria-label="Агенты" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1">
      {tabs.map(([to, label, end]) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
              isActive ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AgentStatusBadge({ status, title }: { status: AgentStatus; title?: string | null }) {
  const [label, tone] = STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone} title={title ?? undefined}>{label}</Badge>;
}

export function ModeBadge({ mode, title }: { mode: AgentMode; title?: string | null }) {
  const [label, tone] = MODE[mode] ?? [mode, "neutral" as const];
  return <Badge tone={tone} title={title ?? undefined}>{label}</Badge>;
}

export function ResultBadge({ result }: { result: ActionResult }) {
  const [label, tone] = RESULT[result] ?? [result, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

type Op = "stop" | "pause" | "resume";

const OPS: Record<Op, { title: string; confirm: string; danger?: boolean; text: (a: Agent) => string }> = {
  stop: {
    title: "Остановить агента?",
    confirm: "Остановить",
    danger: true,
    text: (a) => `«${a.name}» остановится сразу: все его токены (${a.tokens_active}) будут отозваны, следующие запросы получат отказ. Для запуска понадобится возобновить агента и выпустить новый токен.`,
  },
  pause: {
    title: "Поставить на паузу?",
    confirm: "Поставить на паузу",
    text: (a) => `«${a.name}» перестанет выполнять действия, токены сохранятся. Запросы во время паузы получат отказ и попадут в журнал.`,
  },
  resume: {
    title: "Возобновить агента?",
    confirm: "Возобновить",
    text: (a) => `«${a.name}» снова сможет действовать по своему паспорту.`,
  },
};

/** Стоп, пауза и возобновление: причина обязательна, пишется в журнал агента и журнал администраторов. */
export function ControlDialog({ agent, op, onClose, onDone }: { agent: Agent; op: Op; onClose: () => void; onDone: (a: Agent) => void }) {
  const cfg = OPS[op];
  const [mode, setMode] = useState<AgentMode>(agent.mode);
  const exceeded = agent.errors.exceeded;
  return (
    <ReasonModal
      title={cfg.title}
      description={cfg.text(agent)}
      confirmLabel={cfg.confirm}
      danger={cfg.danger}
      minLength={3}
      hint="Причина сохраняется в журнале агента и в журнале действий администраторов."
      onClose={onClose}
      extra={
        op === "resume" ? (
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Режим после возобновления</legend>
            <div className="flex flex-wrap gap-2">
              {(["prepare", "auto"] as AgentMode[]).map((m) => (
                <label key={m} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${mode === m ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink"}`}>
                  <input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                  {m === "auto" ? "Авто" : "Только подготовка"}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">
              «Авто» сбрасывает счёт ошибок: доля считается заново с этого момента.{exceeded ? " Сейчас порог ошибок превышен." : ""}
            </p>
          </fieldset>
        ) : null
      }
      onSubmit={async (reason) => {
        try {
          const body = op === "resume" ? { reason, mode } : { reason };
          onDone(await api<Agent>(`/admin/agents/${encodeURIComponent(agent.key)}/${op}`, { method: "POST", body }));
        } catch (e) {
          throw new Error(apiErrorText(e), { cause: e });
        }
      }}
    />
  );
}

/** Кнопки стоп / пауза / возобновить для текущего статуса. */
export function ControlButtons({ agent, onOp, size = "sm", stack }: { agent: Agent; onOp: (op: Op) => void; size?: "sm" | "md"; stack?: boolean }) {
  if (agent.status === "disabled") return <span className="text-xs text-muted">выключен<br />на этапе 1</span>;
  return (
    <div className={stack ? "flex flex-col items-end gap-2" : "flex flex-wrap justify-end gap-2"}>
      {agent.status === "active" && (
        <Button size={size} onClick={() => onOp("pause")} aria-label={`Пауза: ${agent.name}`}>
          <Pause className="h-4 w-4" /> Пауза
        </Button>
      )}
      {agent.status !== "active" && (
        <Button size={size} variant="primary" onClick={() => onOp("resume")} aria-label={`Возобновить: ${agent.name}`}>
          <Play className="h-4 w-4" /> Возобновить
        </Button>
      )}
      {agent.status !== "stopped" && (
        <Button size={size} variant="danger" onClick={() => onOp("stop")} aria-label={`Остановить: ${agent.name}`}>
          <Square className="h-3.5 w-3.5" /> Стоп
        </Button>
      )}
    </div>
  );
}

export type { Op };
