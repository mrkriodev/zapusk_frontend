import { useMemo } from "react";
import { flatPages, useGetProjectAuditInfiniteQuery, useGetProjectMembersQuery, type AuditEntry, type Project } from "../../api/repository/ProjectsApi";
import { fmtDate, fmtDateTime, roleLabel } from "../../projects/roles";
import { statusLabel } from "../../projects/tasks";
import { MorePages, UserDot } from "../../projects/ProjectBits";
import { card } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// P2: вкладка «Журнал» (audit_view: owner, architect, auditor). Действия — контракт P1 v2, §5.
// details по реализации (zapusk api/projects.py): handle есть только в member.added по @id; в role_changed,
// removed, left — только role, участник — target_id; в ownership_transferred — {from, to} с id пользователей;
// в object.removed — только by: author | author_outside (f33efe3). Поэтому @id и названия ищем по target_id в участниках и в более ранних записях.

const ACTIONS: Record<string, string> = {
  "project.created": "создал(а) проект",
  "project.updated": "изменил(а) проект",
  "project.archived": "отправил(а) проект в архив",
  "project.restored": "вернул(а) проект из архива",
  "project.deleted": "удалил(а) проект",
  "project.ownership_transferred": "передал(а) владение {who}",
  "member.added": "добавил(а) {who} как {role}",
  "member.joined": "вступил(а) в проект по приглашению как {role}",
  "member.role_changed": "сменил(а) роль {who}: {from} → {to}",
  "member.removed": "убрал(а) {who} из проекта",
  "member.removed.role": "убрал(а) {who} ({role}) из проекта",
  "member.left": "вышел(ла) из проекта",
  "invite.created": "пригласил(а) {email} как {role}",
  "invite.revoked": "отозвал(а) приглашение {email}",
  "invite.accepted": "принял(а) приглашение",
  "object.added": "добавил(а) объект «{title}»",
  "object.access.edit": "открыл(а) участникам редактирование объекта «{title}»",
  "object.access.view": "оставил(а) участникам только просмотр объекта «{title}»",
  "object.removed": "убрал(а) объект «{title}»",
  "object.removed.author": "отозвал(а) свой объект «{title}»",
  "object.removed.outside": "отозвал(а) свой объект «{title}» (уже не участник)",
  // P5.6: внешние ссылки; в details — token_prefix и title (подпись может быть пустой)
  "link.created": "создал(а) внешнюю ссылку «{link}»",
  "link.updated": "изменил(а) внешнюю ссылку «{link}»",
  "link.objects_enabled": "показал(а) объекты по ссылке «{link}», подтвердив экспортный контроль",
  "link.revoked": "отозвал(а) внешнюю ссылку «{link}»",
  // P4: в details сразу title, number и {id, handle}
  "milestone.created": "создал(а) этап «{title}»",
  "milestone.created.due": "создал(а) этап «{title}» со сроком {due}",
  "milestone.updated": "изменил(а) этап «{title}»: {fields}",
  "milestone.closed": "завершил(а) этап «{title}»",
  "milestone.reopened": "открыл(а) снова этап «{title}»",
  "milestone.deleted": "удалил(а) этап «{title}»",
  "task.created": "создал(а) задачу #{number} «{title}»",
  "task.created.assignee": "создал(а) задачу #{number} «{title}» для {who}",
  "task.updated": "изменил(а) задачу #{number} «{title}»: {fields}",
  "task.assigned": "назначил(а) задачу #{number} «{title}» на {who}",
  "task.unassigned.manual": "снял(а) ответственного с задачи #{number} «{title}»",
  "task.status_changed": "перевёл(а) задачу #{number} «{title}»: {from} → {to}",
  "task.unassigned": "вышел(ла) из проекта — задача #{number} «{title}» осталась без ответственного",
  "task.unassigned.removed": "убрал(а) {who} из проекта — задача #{number} «{title}» осталась без ответственного",
  "task.deleted": "удалил(а) задачу #{number} «{title}»",
  // P3: сборки; название сборки — в details (created, deleted) или берётся из более новых записей по target_id
  "assembly.created": "создал(а) сборку «{title}»",
  "assembly.created.parts": "создал(а) сборку «{title}» — деталей: {n}",
  "assembly.renamed": "переименовал(а) сборку «{from}» в «{to}»",
  "assembly.updated": "изменил(а) сборку «{title}»: {fields}",
  "assembly.deleted": "удалил(а) сборку «{title}»",
  "assembly.part_missing": "убрал(а) из проекта объект «{object}» — в сборке «{title}» недоступно деталей: {n}",
};

/** Поля сборки в assembly.updated; состав — числа деталей {from, to} */
const ASSEMBLY_FIELDS: Record<string, string> = { title: "название", description: "описание" };

function describeAssembly(e: AuditEntry, names: Names): string | null {
  if (!e.action.startsWith("assembly.")) return null;
  const d = e.details ?? {};
  const known = names.assemblies.get(str(e.target_id));
  const title = typeof d.title === "string" ? d.title : known || t("Без названия");
  switch (e.action) {
    case "assembly.created":
      return Number(d.parts) > 0 ? t(ACTIONS["assembly.created.parts"], { title, n: str(d.parts) }) : t(ACTIONS[e.action], { title });
    case "assembly.updated": {
      const change = (k: string) => d[k] as { from?: unknown; to?: unknown } | undefined;
      const keys = Object.keys(d).filter((k) => k === "parts" || ASSEMBLY_FIELDS[k]);
      const rename = change("title");
      if (keys.length === 1 && rename) return t(ACTIONS["assembly.renamed"], { from: str(rename.from), to: str(rename.to) });
      const fields = keys.map((k) => (k === "parts" ? t("состав (деталей {from} → {to})", { from: str(change("parts")?.from), to: str(change("parts")?.to) }) : t(ASSEMBLY_FIELDS[k])));
      return t(ACTIONS[e.action], { title: rename ? str(rename.to) : title, fields: fields.join(", ") });
    }
    case "assembly.deleted":
      return t(ACTIONS[e.action], { title });
    case "assembly.part_missing":
      return t(ACTIONS[e.action], { title, object: names.objects.get(str(d.object_id)) || t("без названия"), n: str(d.parts) });
    default:
      return null;
  }
}

/** Поля задачи и этапа в task.updated и milestone.updated */
const TASK_FIELDS: Record<string, string> = { title: "название", description: "описание", due_at: "срок", milestone_id: "этап", object_ids: "объекты", due_on: "срок", position: "порядок", status: "статус" };
const who = (v: unknown) => {
  const h = (v as { handle?: string | null } | null)?.handle;
  if ((v as { type?: string } | null)?.type === "assistant") return t("ИИ-ассистента");
  return h ? `@${h}` : "";
};

function describeTask(e: AuditEntry): string | null {
  const d = e.details ?? {};
  const vars = { title: str(d.title) || t("Без названия"), number: str(d.number), who: "", fields: "", from: "", to: "", due: "" };
  switch (e.action) {
    case "milestone.created":
      return d.due_on ? t(ACTIONS["milestone.created.due"], { ...vars, due: fmtDate(str(d.due_on)) }) : t(ACTIONS[e.action], vars);
    case "milestone.updated": {
      const changes = (d.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>;
      const keys = Object.keys(changes);
      if (keys.length === 1 && keys[0] === "status") return t(ACTIONS[changes.status.to === "done" ? "milestone.closed" : "milestone.reopened"], vars);
      return t(ACTIONS[e.action], { ...vars, fields: keys.map((k) => t(TASK_FIELDS[k] ?? k)).join(", ") });
    }
    case "task.created":
      return who(d.assignee) ? t(ACTIONS["task.created.assignee"], { ...vars, who: who(d.assignee) }) : t(ACTIONS[e.action], vars);
    case "task.updated":
      return t(ACTIONS[e.action], { ...vars, fields: ((d.changes ?? []) as string[]).map((k) => t(TASK_FIELDS[k] ?? k)).join(", ") });
    case "task.assigned":
      return who(d.to) ? t(ACTIONS[e.action], { ...vars, who: who(d.to) }) : t(ACTIONS["task.unassigned.manual"], vars);
    case "task.status_changed":
      return t(ACTIONS[e.action], { ...vars, from: statusLabel(str(d.from)).toLowerCase(), to: statusLabel(str(d.to)).toLowerCase() });
    case "task.unassigned":
      return t(ACTIONS[d.reason === "removed" ? "task.unassigned.removed" : "task.unassigned"], { ...vars, who: who(d.user) || t("участник") });
    case "milestone.deleted":
    case "task.deleted":
      return t(ACTIONS[e.action], vars);
    default:
      return null;
  }
}

/** Подписи изменённых полей в project.updated */
const FIELDS: Record<string, string> = { title: "название", description: "описание", starts_on: "начало", ends_on: "окончание" };

type Names = { users: Map<string, string>; objects: Map<string, string>; assemblies: Map<string, string> };

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

function describe(e: AuditEntry, names: Names): string {
  const task = describeTask(e) ?? describeAssembly(e, names);
  if (task) return task;
  const d = e.details ?? {};
  const role = d.role as { from?: string; to?: string } | string | undefined;
  const userId = e.action === "project.ownership_transferred" ? str(d.to) : e.target_type === "member" ? str(e.target_id) : "";
  const handle = str(d.handle) || names.users.get(userId) || "";
  const vars = {
    who: handle ? `@${handle}` : t("участника"),
    email: str(d.email_masked) || t("по почте"),
    title: str(d.title) || names.objects.get(str(e.target_id)) || t("Без названия"),
    role: typeof role === "string" ? roleLabel(role).toLowerCase() : "",
    from: typeof role === "object" && role?.from ? roleLabel(role.from).toLowerCase() : "",
    to: typeof role === "object" && role?.to ? roleLabel(role.to).toLowerCase() : "",
    link: str(d.title) || (d.token_prefix ? `${str(d.token_prefix)}…` : t("без подписи")),
  };
  if (e.action === "member.added" && d.via === "invite") return t(ACTIONS["member.joined"], vars);
  if (e.action === "object.removed" && d.by === "author") return t(ACTIONS["object.removed.author"], vars);
  if (e.action === "object.removed" && d.by === "author_outside") return t(ACTIONS["object.removed.outside"], vars);
  if (e.action === "object.access_changed") return t(ACTIONS[d.after === "edit" ? "object.access.edit" : "object.access.view"], vars);
  if (e.action === "member.removed" && vars.role) return t(ACTIONS["member.removed.role"], vars);
  if (e.action === "project.updated") {
    const fields = Object.keys(d).filter((k) => FIELDS[k]).map((k) => t(FIELDS[k]));
    if (fields.length) return t("изменил(а) проект: {fields}", { fields: fields.join(", ") });
  }
  return ACTIONS[e.action] ? t(ACTIONS[e.action], vars) : e.action;
}

/** @id по id пользователя и названия объектов: из участников, авторов записей и самих записей журнала */
function collectNames(items: AuditEntry[], members: { user: { id: string; handle: string } }[]): Names {
  const users = new Map<string, string>();
  const objects = new Map<string, string>();
  const assemblies = new Map<string, string>();
  for (const m of members) users.set(m.user.id, m.user.handle);
  for (const e of items) {
    if (e.actor) users.set(e.actor.id, e.actor.handle);
    const id = str(e.target_id);
    if (e.target_type === "member" && typeof e.details?.handle === "string" && !users.has(id)) users.set(id, e.details.handle);
    if (e.target_type === "object" && typeof e.details?.title === "string" && !objects.has(id)) objects.set(id, e.details.title);
    // записи идут от новых к старым: первое найденное название сборки — последнее
    if (e.target_type === "assembly" && !assemblies.has(id)) {
      const title = e.details?.title;
      const latest = typeof title === "string" ? title : (title as { to?: unknown } | undefined)?.to;
      if (typeof latest === "string") assemblies.set(id, latest);
    }
  }
  return { users, objects, assemblies };
}

export default function ProjectJournal({ project }: { project: Project }) {
  const audit = useGetProjectAuditInfiniteQuery(project.id);
  const { data, isLoading, isError } = audit;
  const members = useGetProjectMembersQuery(project.id);
  const items = useMemo(() => flatPages(data), [data]);
  const names = useMemo(() => collectNames(items, members.data?.items ?? []), [items, members.data]);
  return (
    <div>
      <p className="mb-3 text-sm text-muted">{t("Кто и что менял в проекте. Журнал видят владелец, архитекторы и аудиторы.")}</p>
      {isLoading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {isError && <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить журнал.")}</p>}
      {!isLoading && !isError && items.length === 0 && <div className={`${card} p-8 text-center text-sm text-ink-2`}>{t("Записей пока нет.")}</div>}
      {items.length > 0 && (
        <ol data-testid="project-journal" className={`${card} divide-y divide-line p-1`}>
          {items.map((e) => (
            <li key={e.id} data-action={e.action} className="flex items-start gap-3 px-3 py-2.5">
              {e.actor ? <UserDot user={e.actor} size="sm" /> : <span className="h-7 w-7 shrink-0 rounded-full bg-panel-3" />}
              {/* Первая строка текста и дата — по центру аватара 28 px (py-1 к строке 20 px), длинный текст переносится под ней (замечание дизайнера 22.12) */}
              <p className="min-w-0 flex-1 py-1 text-sm leading-5 text-ink-2">
                <span className="font-medium text-ink">{e.actor ? `@${e.actor.handle}` : t("Система")}</span> {describe(e, names)}
              </p>
              <time dateTime={e.at} className="shrink-0 py-1 text-xs leading-5 text-muted">{fmtDateTime(e.at)}</time>
            </li>
          ))}
        </ol>
      )}
      {!isError && <MorePages q={audit} />}
    </div>
  );
}
