import type { ProjectRole, UserRef } from "../api/repository/ProjectsApi";
import { roleLabel } from "./roles";
import { t } from "../i18n/i18n";

// Цвет кружка — от @id, чтобы один человек везде был одного цвета
const TONES = ["bg-accent-soft text-accent-text", "bg-success-soft text-success", "bg-warning-soft text-warning", "bg-danger-soft text-danger", "bg-panel-3 text-ink-2"];
const tone = (s: string) => TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

export function UserDot({ user, size = "md" }: { user: Pick<UserRef, "handle" | "name">; size?: "sm" | "md" }) {
  const letter = (user.name || user.handle || "?").trim().charAt(0).toUpperCase();
  const dim = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-sm";
  return <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full font-medium ring-2 ring-panel ${dim} ${tone(user.handle)}`}>{letter}</span>;
}

/** Ряд кружков участников и «+N» */
export function UserStack({ users, total }: { users: UserRef[]; total?: number }) {
  const shown = users.slice(0, 5);
  const rest = (total ?? users.length) - shown.length;
  return (
    <span className="flex items-center -space-x-2" title={shown.map((u) => `@${u.handle}`).join(", ")}>
      {shown.map((u) => <UserDot key={u.id} user={u} size="sm" />)}
      {rest > 0 && <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-panel-3 px-1.5 text-[11px] font-medium text-ink-2 ring-2 ring-panel">+{rest}</span>}
    </span>
  );
}

const ROLE_TONE: Record<ProjectRole, string> = {
  owner: "bg-accent-soft text-accent-text",
  architect: "bg-accent-soft text-accent-text",
  engineer: "bg-success-soft text-success",
  viewer: "bg-panel-3 text-ink-2",
  auditor: "bg-warning-soft text-warning",
};

export function RoleBadge({ role, mine }: { role: ProjectRole; mine?: boolean }) {
  return (
    <span data-role-badge={role} className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_TONE[role] ?? ROLE_TONE.viewer}`}>
      {mine ? t("Моя роль: {role}", { role: roleLabel(role) }) : roleLabel(role)}
    </span>
  );
}

/** Полоска сроков: доля прошедшего времени */
export function TermBar({ value }: { value: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={t("Прошло времени по срокам")}>
      <span className={`block h-full rounded-full ${value >= 100 ? "bg-danger" : "bg-accent"}`} style={{ width: `${value}%` }} />
    </span>
  );
}

/** «Показать ещё» для списков по курсору бэкенда */
export function MorePages({ q }: { q: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  if (!q.hasNextPage) return null;
  return (
    <div className="mt-3 flex justify-center">
      <button type="button" data-action="more" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}
        className="inline-flex h-9 items-center rounded-full bg-panel-2 px-4 text-sm font-medium text-ink-2 ring-1 ring-line/70 transition-colors hover:text-ink disabled:opacity-60">
        {q.isFetchingNextPage ? t("Загрузка…") : t("Показать ещё")}
      </button>
    </div>
  );
}
