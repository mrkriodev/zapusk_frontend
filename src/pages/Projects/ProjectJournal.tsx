import { useGetProjectAuditQuery, type AuditEntry, type Project } from "../../api/repository/ProjectsApi";
import { fmtDateTime, roleLabel } from "../../projects/roles";
import { UserDot } from "../../projects/ProjectBits";
import { card } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// P2: вкладка «Журнал» (audit_view: owner, architect, auditor). Действия — контракт P1, §5.

const ACTIONS: Record<string, string> = {
  "project.created": "создал(а) проект",
  "project.updated": "изменил(а) проект",
  "project.archived": "отправил(а) проект в архив",
  "project.restored": "вернул(а) проект из архива",
  "project.deleted": "удалил(а) проект",
  "project.ownership_transferred": "передал(а) владение {who}",
  "member.added": "добавил(а) {who} как {role}",
  "member.role_changed": "сменил(а) роль {who}: {from} → {to}",
  "member.removed": "убрал(а) {who} из проекта",
  "member.left": "вышел(ла) из проекта",
  "invite.created": "пригласил(а) {email} как {role}",
  "invite.revoked": "отозвал(а) приглашение {email}",
  "invite.accepted": "принял(а) приглашение",
  "object.added": "добавил(а) объект «{title}»",
  "object.removed": "убрал(а) объект «{title}»",
};

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

function describe(e: AuditEntry): string {
  const d = e.details ?? {};
  const role = d.role as { from?: string; to?: string } | string | undefined;
  const vars = {
    who: d.handle ? `@${str(d.handle)}` : "",
    email: str(d.email_masked),
    title: str(d.title) || t("Без названия"),
    role: typeof role === "string" ? roleLabel(role).toLowerCase() : "",
    from: typeof role === "object" && role?.from ? roleLabel(role.from).toLowerCase() : "",
    to: typeof role === "object" && role?.to ? roleLabel(role.to).toLowerCase() : "",
  };
  return ACTIONS[e.action] ? t(ACTIONS[e.action], vars) : e.action;
}

export default function ProjectJournal({ project }: { project: Project }) {
  const { data, isLoading, isError } = useGetProjectAuditQuery(project.id);
  const items = data?.items ?? [];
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
              <p className="min-w-0 flex-1 text-sm text-ink-2">
                <span className="font-medium text-ink">{e.actor ? `@${e.actor.handle}` : t("Система")}</span> {describe(e)}
              </p>
              <time dateTime={e.at} className="shrink-0 text-xs text-muted">{fmtDateTime(e.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
