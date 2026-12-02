import { useEffect, useState } from "react";
import { api } from "./api";
import { canAccess } from "./roles";

/** Раздел «Инфраструктура» (/admin/infra/*). Контракт — api/openapi.yaml (тег infra) в mrkriodev/zapusk, api/infra/routes.py. */

export type InfraState = "ok" | "degraded" | "stale" | "down" | "planned_off" | "unknown";
export type OverallStatus = "ok" | "degraded" | "down" | "unknown";
export type InfraRange = "1h" | "24h" | "7d" | "30d";
type Tone = "success" | "warning" | "danger" | "neutral";

export const RANGES: { id: InfraRange; label: string }[] = [
  { id: "1h", label: "1 ч" },
  { id: "24h", label: "24 ч" },
  { id: "7d", label: "7 дн." },
  { id: "30d", label: "30 дн." },
];
export const isRange = (v: string): v is InfraRange => RANGES.some((r) => r.id === v);

export const STATE: Record<InfraState, [string, Tone]> = {
  ok: ["Работает", "success"],
  degraded: ["С перебоями", "warning"],
  stale: ["Нет сигнала", "warning"],
  down: ["Упал", "danger"],
  planned_off: ["Выключен по плану", "neutral"],
  unknown: ["Нет данных", "neutral"],
};
export const stateOf = (s: string | null | undefined): [string, Tone] => STATE[(s ?? "unknown") as InfraState] ?? STATE.unknown;

export const OVERALL: Record<OverallStatus, { label: string; tone: Tone }> = {
  ok: { label: "Всё работает", tone: "success" },
  degraded: { label: "Есть перебои", tone: "warning" },
  down: { label: "Авария", tone: "danger" },
  unknown: { label: "Нет данных", tone: "neutral" },
};
export const overallOf = (s: string | null | undefined) => OVERALL[(s ?? "unknown") as OverallStatus] ?? OVERALL.unknown;

export const DOT: Record<Tone, string> = { success: "bg-success", warning: "bg-warning", danger: "bg-danger", neutral: "bg-subtle" };

export type InfraAlert = { id: string; severity: "warning" | "critical"; rule: string; title: string; message?: string | null; target?: string | null; since: string };

export type InfraCheck = {
  id: string;
  name: string;
  url: string;
  state: InfraState;
  last_code: number | null;
  last_ms: number | null;
  last_at: string | null;
  last_error?: string | null;
  p95_ms_24h: number | null;
  uptime_30d_pct: number | null;
  fails_in_row?: number;
  tls_days_left: number | null;
  tls_expires_at?: string | null;
  parts?: Record<string, string> | null;
};

export type InfraBackup = {
  at: string | null;
  name?: string | null;
  size_bytes: number | null;
  count?: number | null;
  offsite: boolean;
  offsite_at?: string | null;
  qdrant_snapshot_at?: string | null;
  restore_check_at?: string | null;
  /** ok | stale | error (бэкенд); всё, кроме ok и stale, — авария. */
  status: string;
  error?: string | null;
};

export type InfraFeedItem = { kind: string; at: string; id: string; title: string; detail?: string | null; severity?: "warning" | "critical" | null };

export type InfraSummary = {
  sites_up: number;
  sites_total: number;
  sites_p95_ms: number | null;
  services_up: number;
  services_total: number;
  services_planned_off: number;
  services_down: number;
  services_degraded?: number;
  http_5xx_share_24h: number | null;
  http_5xx_24h: number | null;
  http_requests_24h: number | null;
  http_5xx_warn_pct: number;
  last_backup: InfraBackup | null;
};

export type InfraOverview = {
  generated_at: string;
  status: OverallStatus;
  alerts: InfraAlert[];
  sla_30d: { id: string; label: string; uptime_pct: number | null }[];
  checks: InfraCheck[];
  /** full — superadmin и core_engineer, status — support (summary/hosts/feed = null). */
  access?: "full" | "status";
  summary: InfraSummary | null;
  hosts?: InfraHost[] | null;
  feed?: InfraFeedItem[] | null;
};

export type InfraHost = {
  id: string;
  name: string;
  roles: string[];
  os: string | null;
  kernel?: string | null;
  vcpu: number | null;
  mem_total_bytes: number | null;
  uptime_s: number | null;
  security_updates: number | null;
  updates_pending?: number | null;
  reboot_required?: boolean | null;
  agent_version?: string | null;
  last_seen_at: string | null;
  state: InfraState;
  cpu_pct: number | null;
  load: number[] | null;
  mem_used_bytes: number | null;
  swap_used_bytes: number | null;
  swap_total_bytes: number | null;
  disks: { mount: string; total_bytes: number; free_bytes: number; free_pct?: number | null }[];
  net_rx_bps: number | null;
  net_tx_bps: number | null;
  docker_error?: string | null;
  thresholds: { cpu_warn_pct: number; cpu_crit_pct: number; mem_warn_pct: number; disk_free_warn_pct: number; disk_free_crit_pct: number; disk_free_crit_gb: number };
};

export type InfraService = {
  id: string;
  name: string;
  kind: "container" | "systemd" | "static";
  host_id: string | null;
  container?: string | null;
  port: number | null;
  note?: string | null;
  state: InfraState;
  expected?: boolean;
  planned_off?: boolean;
  planned_off_note?: string | null;
  health: { kind: "docker" | "http" | "tcp" | "sql" | "heartbeat" | "checks" | "none"; target?: string | null; ok: boolean | null; latency_ms: number | null; heartbeat_age_s: number | null; message?: string | null } | null;
  uptime_s: number | null;
  started_at?: string | null;
  restarts_24h: number | null;
  cpu_pct: number | null;
  mem_bytes: number | null;
  mem_limit_bytes: number | null;
  version: string | null;
  image?: string | null;
  updated_at?: string | null;
};

export type InfraSeries = { metric: string; range: InfraRange; unit: "pct" | "bytes" | "bps" | "load" | "ms"; step_s: number; points: [string, number | null][]; warn?: number | null; crit?: number | null };

export const DEFAULT_THRESHOLDS: InfraHost["thresholds"] = { cpu_warn_pct: 85, cpu_crit_pct: 95, mem_warn_pct: 90, disk_free_warn_pct: 15, disk_free_crit_pct: 5, disk_free_crit_gb: 1.5 };

/** Состояние свободного места по порогам §4: < 15 % — предупреждение, < 5 % или < 1,5 ГБ — авария. */
export function diskTone(d: { total_bytes: number; free_bytes: number }, t = DEFAULT_THRESHOLDS): Tone {
  const pct = d.total_bytes ? (d.free_bytes / d.total_bytes) * 100 : 100;
  if (pct < t.disk_free_crit_pct || d.free_bytes < t.disk_free_crit_gb * 1024 ** 3) return "danger";
  if (pct < t.disk_free_warn_pct) return "warning";
  return "success";
}
export const pctTone = (v: number | null | undefined, warn: number, crit = 101): Tone => (v == null ? "neutral" : v >= crit ? "danger" : v >= warn ? "warning" : "success");

const nf1 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function fmtBytes(b: number | null | undefined) {
  if (b == null) return "—";
  const u = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  let i = 0;
  let v = b;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i >= 3 ? nf1.format(v) : Math.round(v)} ${u[i]}`;
}
export const fmtGb = (b: number | null | undefined) => (b == null ? "—" : nf1.format(b / 1024 ** 3));
export function fmtBps(b: number | null | undefined) {
  if (b == null) return "—";
  if (b >= 1e6) return `${nf1.format(b / 1e6)} Мбит/с`;
  if (b >= 1e3) return `${Math.round(b / 1e3)} кбит/с`;
  return `${Math.round(b)} бит/с`;
}
export const fmtPct = (v: number | null | undefined, digits = 0) => (v == null ? "—" : `${digits ? nf2.format(v) : Math.round(v)} %`);
export const fmtPct1 = (v: number | null | undefined) => (v == null ? "—" : `${nf1.format(v)} %`);
export const fmtLoad = (v: number | null | undefined) => (v == null ? "—" : nf2.format(v));

/** «2 дн. 4 ч», «6 ч 20 мин», «12 мин» */
export function fmtUptime(s: number | null | undefined) {
  if (s == null) return "—";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d >= 7) return `${d} дн.`;
  if (d) return h ? `${d} дн. ${h} ч` : `${d} дн.`;
  if (h) return `${h} ч ${m} мин`;
  return m ? `${m} мин` : `${Math.round(s)} с`;
}
export function fmtAgo(s: number | null | undefined) {
  if (s == null) return "—";
  if (s < 60) return `${Math.round(s)} с назад`;
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  return `${fmtUptime(s)} назад`;
}

/** Всё, кроме полосы статуса и внешних проверок: superadmin и core_engineer (только чтение). */
export const canSeeInfraDetails = (roles: readonly string[] | undefined) => canAccess(roles, "infra_details");
export const canEditAlertRules = (roles: readonly string[] | undefined) => !!roles?.includes("superadmin");

/* Точка общего статуса в меню: один опрос на всё приложение, раз в 30 с, только когда вкладка видна. */
let cached: OverallStatus | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const subs = new Set<(s: OverallStatus | null) => void>();
function poll() {
  if (document.visibilityState !== "visible") return;
  api<InfraOverview>("/admin/infra/overview")
    .then((o) => setInfraStatus(o.status))
    .catch(() => setInfraStatus("unknown"));
}
/** Страница «Сводка» уже получила overview — делимся статусом с меню без второго запроса. */
export function setInfraStatus(s: OverallStatus) {
  if (s === cached) return;
  cached = s;
  subs.forEach((f) => f(s));
}
export function useInfraStatus(enabled: boolean) {
  const [status, setStatus] = useState<OverallStatus | null>(cached);
  useEffect(() => {
    if (!enabled) return;
    subs.add(setStatus);
    if (!timer) {
      // Первый запрос откладываем, чтобы не мешать загрузке открытого экрана
      setTimeout(poll, 1500);
      timer = setInterval(poll, 30_000);
    }
    return () => {
      subs.delete(setStatus);
      if (!subs.size && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, [enabled]);
  return enabled ? status : null;
}

/** Миллисекунды: до 10 мс — с десятыми, дальше целыми. */
export const fmtMs = (v: number | null | undefined) => (v == null ? "—" : v < 10 ? nf1.format(v) : String(Math.round(v)));
