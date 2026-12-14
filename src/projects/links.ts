import type { ProjectLink, TaskStatus } from "../api/repository/ProjectsApi";
import { t } from "../i18n/i18n";

// P5 (ТЗ 9.6.10, контракт P1 §P5): общие подписи внешних ссылок — вкладка «Ссылки» и страница /p/{token}

/** Подтверждение владельца перед показом объектов по ссылке (P5.5): в запросе уходит export_check_confirmed: true */
export const EXPORT_CHECK =
  "Я, владелец проекта, проверил(а) объекты на экспортный контроль. Объекты «контролируемого» класса, включая группу ЖРД, можно показывать по этой ссылке.";
export const EXPORT_CHECK_HINT = "По ссылке видно только облегчённое 3D-превью. Файлы STL и STEP, спецификация и расчёты не отдаются.";

/** Что по ссылке не видно никогда (P5.1) */
/** Что увидит получатель ссылки: публичная страница всегда показывает название и описание проекта */
export const visibleByLink = (showTasks: boolean) =>
  showTasks ? "По ссылке будут видны название и описание проекта, этапы и задачи без описаний." : "По ссылке будут видны название и описание проекта.";

export const NEVER_SHOWN =
  "По ссылке не видны участники и роли (кроме @id владельца), почта, ответственные, описания задач и этапов, журнал, чат, файлы, спецификация и расчёты.";

/** Срок действия ссылки, дней (контракт: 1–365, по умолчанию 30) */
export const EXPIRY_DAYS = [1, 7, 30, 90, 365] as const;
export const DEFAULT_EXPIRY = 30;
const EXPIRY_LABEL: Record<number, string> = { 1: "1 день", 7: "7 дней", 30: "30 дней", 90: "90 дней", 365: "1 год" };
export const expiryLabel = (days: number) => t(EXPIRY_LABEL[days] ?? String(days));

const STATUS: Record<ProjectLink["status"], string> = { active: "Действует", expired: "Срок истёк", revoked: "Отозвана" };
export const linkStatusLabel = (s: ProjectLink["status"]) => t(STATUS[s] ?? s);
export const LINK_TONE: Record<ProjectLink["status"], string> = {
  active: "bg-success-soft text-success",
  expired: "bg-warning-soft text-warning",
  revoked: "bg-panel-3 text-ink-2",
};

/** Адрес без токена для списка: «zapusk.io/p/Ab12Cd…» */
export const linkMask = (prefix: string) => `zapusk.io/p/${prefix}…`;

const TASK: Record<TaskStatus, string> = { new: "Новая", in_progress: "В работе", review: "На проверке", done: "Готова" };
export const taskStatusLabel = (s: TaskStatus) => t(TASK[s] ?? s);
export const TASK_TONE: Record<TaskStatus, string> = {
  new: "bg-panel-3 text-ink-2",
  in_progress: "bg-accent-soft text-accent-text",
  review: "bg-warning-soft text-warning",
  done: "bg-success-soft text-success",
};
