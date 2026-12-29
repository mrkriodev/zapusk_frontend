import type { AssignableRole, ProjectObject, ProjectRole } from "../api/repository/ProjectsApi";
import { getLocale, t } from "../i18n/i18n";
import { serverNow } from "../api/serverClock";
import { sameUserId } from "../utils/userId";

/** Роли проекта (9.6.2) — порядок в списках выбора */
export const ROLES: ProjectRole[] = ["owner", "architect", "engineer", "viewer", "auditor"];
/** Роли, которые можно выдать приглашением или сменой роли (владелец один, передача владения — отдельное действие) */
export const ASSIGNABLE: AssignableRole[] = ["architect", "engineer", "viewer", "auditor"];

const LABEL: Record<ProjectRole, string> = { owner: "Владелец", architect: "Архитектор", engineer: "Инженер", viewer: "Наблюдатель", auditor: "Аудитор" };
const HINT: Record<ProjectRole, string> = {
  owner: "Все права, в том числе удаление проекта и передача владения.",
  architect: "Все рабочие права, кроме удаления проекта и смены владельца.",
  engineer: "Создаёт объекты и добавляет их в проект.",
  viewer: "Только смотрит проект и объекты.",
  auditor: "Читает всё, включая журнал; ничего не меняет.",
};
export const roleLabel = (role: ProjectRole | string) => t(LABEL[role as ProjectRole] ?? role);
export const roleHint = (role: ProjectRole) => t(HINT[role]);

/** Матрица 9.6.2 (контракт P1, §4): что можно роли в проекте. Фронт прячет недоступное, окончательно проверяет сервер. */
export function can(role: ProjectRole | undefined, archived = false) {
  const owner = role === "owner";
  const manage = owner || role === "architect";
  const live = !archived;
  return {
    /** objects_include: включать объекты — owner, architect, engineer (и только свои: включает автор, 9.3) */
    addObjects: live && (manage || role === "engineer"),
    /** убрать объект: owner и architect — любой; engineer — свой (автор или сам добавил);
     *  автор — свой всегда: при любой роли и в архиве (отзыв согласия 9.3, контракт v2) */
    removeObject: (o: Pick<ProjectObject, "author" | "added_by">, myId?: string) =>
      sameUserId(o.author?.id, myId) || (live && (manage || (role === "engineer" && sameUserId(o.added_by.id, myId)))),
    /** objects_edit: работать с объектом, который автор открыл на редактирование — owner, architect, engineer */
    editObjects: live && (manage || role === "engineer"),
    /** members_manage: приглашать, удалять, менять роли — owner, architect (архитектор не трогает владельца) */
    manageMembers: live && manage,
    manageMember: (memberRole: ProjectRole, isMe: boolean) => live && manage && memberRole !== "owner" && !isMe,
    /** milestones: описание и сроки — owner, architect */
    editTerms: live && manage,
    /** audit_view: журнал — owner, architect, auditor */
    viewAudit: manage || role === "auditor",
    /** links_manage (P5): внешние ссылки — owner, architect; в архиве ссылки видны и отзываются, но не создаются и не меняются */
    manageLinks: manage,
    editLinks: live && manage,
    /** P5.5: показывать объекты по ссылке — только owner, после подтверждения экспортной проверки */
    linkObjects: live && owner,
    /** project_admin: переименовать, архивировать, удалить, передать владение — только owner */
    admin: owner,
    /** выйти из проекта может любой участник, кроме владельца */
    leave: !!role && !owner,
  };
}

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
export const fmtDate = (iso?: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(getLocale(), DATE) : "");
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(getLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** «12 дек. 2026 — 30 мар. 2027», «с 12 дек. 2026», «до 30 мар. 2027» или пусто */
export function fmtTerm(start?: string | null, end?: string | null): string {
  if (start && end) return `${fmtDate(start)} — ${fmtDate(end)}`;
  if (start) return t("с {date}", { date: fmtDate(start) });
  if (end) return t("до {date}", { date: fmtDate(end) });
  return "";
}

/** Прогресс по срокам: доля прошедшего времени, 0..100, или null без обеих дат */
export function termProgress(start?: string | null, due?: string | null, now = serverNow()): number | null {
  if (!start || !due) return null;
  const a = Date.parse(`${start}T00:00:00`), b = Date.parse(`${due}T23:59:59`);
  if (!(b > a)) return null;
  return Math.max(0, Math.min(100, Math.round(((now - a) / (b - a)) * 100)));
}

export const detailCode = (e: unknown): string | null => {
  const d = (e as { data?: { detail?: { code?: string } | string } } | null)?.data?.detail;
  return typeof d === "string" ? d : d?.code ?? null;
};
export const httpStatus = (e: unknown): number | string | undefined => (e as { status?: number | string } | null)?.status;

/** Тексты ошибок контракта P1 (§6) — ключи словаря */
export const ERRORS: Record<string, string> = {
  project_forbidden: "Для этого действия вашей роли не хватает прав.",
  project_kind_chat: "«Файлы из чатов» — служебный проект: участников и объектов в нём нет.",
  project_not_empty: "В проекте есть файлы. Удалите проект вместе с файлами.",
  object_consent_required: "Добавить объект в проект может только его автор.",
  object_not_found: "Объект не найден.",
  object_already_in_project: "Этот объект уже есть в проекте.",
  user_not_found: "Пользователь с таким @id не найден.",
  member_not_found: "Участник не найден.",
  already_member: "Этот пользователь уже в проекте.",
  owner_required: "Это действие недоступно для владельца проекта.",
  project_archived: "Проект в архиве: менять участников и объекты нельзя. Выйти из проекта и убрать свой объект можно.",
  members_limit: "В проекте уже {n} участников — это предел.",
  invites_limit: "Открытых приглашений уже {n} — отзовите ненужные.",
  invite_expired: "Срок приглашения истёк. Попросите прислать новое.",
  invite_used: "Это приглашение уже принято.",
  invite_not_found: "Приглашение не найдено или отозвано.",
  invite_email_mismatch: "Приглашение отправлено на другую почту. Войдите в аккаунт с той почтой, на которую оно пришло.",
  handle_invalid: "От 3 до 20 символов: латинские буквы, цифры и «_».",
  handle_reserved: "Этот @id зарезервирован. Выберите другой.",
  handle_taken: "Этот @id уже занят.",
  handle_change_used: "@id уже меняли — второй раз сменить нельзя.",
  validation: "Проверьте поля формы.",
  links_limit: "Активных ссылок уже 20 — отзовите ненужные.",
  export_check_required: "Подтвердите проверку экспортного контроля, чтобы показать объекты по ссылке.",
  // P4: задачи и этапы
  task_not_found: "Задача не найдена: её могли удалить.",
  milestone_not_found: "Этап не найден: его могли удалить.",
  assignee_not_member: "Ответственным можно назначить только участника проекта.",
  assistant_unavailable: "ИИ-ассистент проекта появится позже.",
  object_not_in_project: "Этого объекта нет в проекте.",
  tasks_limit: "В проекте уже 2000 задач — это предел.",
  milestones_limit: "В проекте уже 200 этапов — это предел.",
  // P3: сборки
  assembly_not_found: "Сборка не найдена: её могли удалить.",
  assembly_revision_conflict: "Сборку изменил другой участник. Перечитайте её.",
  assemblies_limit: "В проекте уже 500 сборок — это предел.",
  assembly_part_not_in_project: "Деталью сборки может быть только объект этого проекта.",
  assembly_part_version_not_found: "У объекта нет такой версии CAD.",
  assembly_transform_invalid: "Положение задано неверно: нужен поворот без масштаба и смещение не больше 100 000 мм.",
  assembly_parts_limit: "В сборке не больше 200 деталей.",
};
/** Пределы контракта P1 v2 по умолчанию: 20 участников, 50 открытых приглашений. Число берём из ответа бэкенда
 *  (поле limit, если появится, иначе число из message «В проекте уже 20 участников — это максимум») */
const LIMITS: Record<string, number> = { members_limit: 20, invites_limit: 50 };
const limitOf = (e: unknown, fallback: number): number => {
  const d = (e as { data?: { detail?: { limit?: unknown; message?: unknown } } } | null)?.data?.detail;
  if (typeof d?.limit === "number" && d.limit > 0) return d.limit;
  const m = typeof d?.message === "string" ? d.message.match(/\d+/) : null;
  return m ? Number(m[0]) : fallback;
};
export const errorText = (e: unknown, fallback = "Не удалось выполнить действие. Попробуйте ещё раз."): string => {
  const code = detailCode(e);
  if (code && LIMITS[code]) return t(ERRORS[code], { n: limitOf(e, LIMITS[code]) });
  return t(code && ERRORS[code] ? ERRORS[code] : fallback);
};

/** @id: формат контракта ^[a-z0-9_]{3,20}$; ведущий «@» допускаем */
export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
export const normHandle = (s: string) => s.trim().replace(/^@/, "").toLowerCase();
