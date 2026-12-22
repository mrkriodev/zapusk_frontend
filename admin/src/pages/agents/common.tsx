import { useState } from "react";
import { NavLink } from "react-router-dom";
import { Pause, Play, Search, SlidersHorizontal, Square, X } from "lucide-react";
import { api } from "../../api";
import { apiErrorText, MODE, RESULT, STATUS, type ActionResult, type Agent, type AgentMode, type AgentState, type AgentStatus } from "../../agents";
import ReasonModal from "../../components/ReasonModal";
import { Badge, Button, inputCls } from "../../components/ui";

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

/** mode — смена режима у работающего агента: тот же POST …/resume с {reason, mode}, статус остаётся active */
type Op = "stop" | "pause" | "resume" | "mode";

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
  mode: {
    title: "Сменить режим агента?",
    confirm: "Сменить режим",
    text: (a) => `«${a.name}» продолжит работать, меняется только режим: «Авто» — действует сам по паспорту, «Только подготовка» — готовит, решает человек.`,
  },
};

/** Подпись режима в диалоге и на кнопке */
const modeLabel = (m: AgentMode) => (m === "auto" ? "Авто" : "Только подготовка");

/** Стоп, пауза и возобновление: причина обязательна, пишется в журнал агента и журнал администраторов. */
export function ControlDialog({ agent, op, onClose, onDone }: { agent: Agent; op: Op; onClose: () => void; onDone: (a: Agent) => void }) {
  const cfg = OPS[op];
  // Смена режима: по умолчанию выбран другой режим — текущий уже действует
  const [mode, setMode] = useState<AgentMode>(op === "mode" ? (agent.mode === "auto" ? "prepare" : "auto") : agent.mode);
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
        op === "resume" || op === "mode" ? (
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">{op === "mode" ? `Новый режим (сейчас: ${modeLabel(agent.mode)})` : "Режим после возобновления"}</legend>
            <div className="flex flex-wrap gap-2">
              {(["prepare", "auto"] as AgentMode[]).map((m) => (
                <label key={m} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${mode === m ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink"}`}>
                  <input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />
                  {modeLabel(m)}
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
          const body = op === "resume" || op === "mode" ? { reason, mode } : { reason };
          const path = op === "mode" ? "resume" : op;
          onDone(await api<Agent>(`/admin/agents/${encodeURIComponent(agent.key)}/${path}`, { method: "POST", body }));
        } catch (e) {
          throw new Error(apiErrorText(e), { cause: e });
        }
      }}
    />
  );
}

/** Кнопки стоп / пауза / возобновить для текущего статуса; у работающего — ещё смена режима. */
export function ControlButtons({ agent, onOp, size = "sm", stack }: { agent: Agent; onOp: (op: Op) => void; size?: "sm" | "md"; stack?: boolean }) {
  if (agent.status === "disabled") return <span className="text-xs text-muted">выключен<br />на этапе 1</span>;
  return (
    <div className={stack ? "flex flex-col items-end gap-2" : "flex flex-wrap justify-end gap-2"}>
      {agent.status === "active" && (
        <Button size={size} onClick={() => onOp("mode")} aria-label={`Сменить режим: ${agent.name}`} title="Сменить режим">
          <SlidersHorizontal className="h-4 w-4" /> Режим: {MODE[agent.mode]?.[0] ?? agent.mode}
        </Button>
      )}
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

/** Плашка состояния (+ режим у работающего агента) и пояснения одной-двумя строками */
export function AgentStateBadge({ s, compact, mode }: { s: AgentState; compact?: boolean; mode?: AgentMode }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={s.tone}>{s.label}</Badge>
        {mode && <span data-testid="agent-mode"><ModeBadge mode={mode} /></span>}
      </div>
      {s.hints.length > 0 && (
        <div className={`mt-1 break-words text-xs text-muted ${compact ? "line-clamp-2" : ""}`} title={s.hints.join("; ")}>{s.hints.join(" · ")}</div>
      )}
    </div>
  );
}

/**
 * Переключатель «работает / не работает»: включение — возобновление, выключение — пауза.
 * Сам ничего не отправляет: открывает тот же диалог с причиной (ControlDialog), что и кнопки.
 */
export function AgentSwitch({ agent, onOp, disabled }: { agent: Agent; onOp: (op: Op) => void; disabled?: boolean }) {
  const on = agent.status === "active";
  const off = agent.status === "disabled" || disabled;
  const title = agent.status === "disabled" ? "Выключен на этапе 1 — включение не предусмотрено" : on ? "Поставить на паузу" : "Возобновить";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`Работает: ${agent.name}`}
      title={title}
      disabled={off}
      onClick={() => onOp(on ? "pause" : "resume")}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50 ${on ? "bg-success" : "bg-line-strong"}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[22px]" : "translate-x-0.5"}`} />
    </button>
  );
}

/** Поиск по уже загруженному списку: без задержки и без запросов к серверу */
export function FilterSearch({ value, onChange, label, placeholder, className = "" }: { value: string; onChange: (v: string) => void; label: string; placeholder: string; className?: string }) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
      <input type="search" aria-label={label} className={`${inputCls} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button type="button" aria-label="Очистить" onClick={() => onChange("")} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-panel-2">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** Кнопки-фильтры «Все · Работают · …» со счётчиками */
export function FilterChips<K extends string>({ value, onChange, items, label }: { value: K; onChange: (k: K) => void; items: [K, string, number][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map(([k, l, n]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors ${value === k ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"}`}
        >
          {l} <span className="tabular text-xs opacity-75">{n}</span>
        </button>
      ))}
    </div>
  );
}

export type { Op };
