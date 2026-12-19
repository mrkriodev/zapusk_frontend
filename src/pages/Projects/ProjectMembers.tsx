import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AtSign, Check, Clock, Copy, Crown, Link2, LogOut, Mail, UserPlus } from "lucide-react";
import SelectBox from "../../components/SelectBox";
import {
  useChangeProjectMemberRoleMutation, useGetProjectMembersQuery, useInviteProjectMemberMutation, useRemoveProjectMemberMutation,
  useRevokeProjectInviteMutation, useTransferProjectMutation, type AssignableRole, type InviteResult, type Project, type ProjectInvite, type ProjectMember,
} from "../../api/repository/ProjectsApi";
import { ASSIGNABLE, HANDLE_RE, ROLES, can, errorText, fmtDate, normHandle, roleHint, roleLabel } from "../../projects/roles";
import { RoleBadge, UserDot } from "../../projects/ProjectBits";
import { card, danger, field, primary, secondary } from "../../projects/styles";
import { sameUserId } from "../../utils/userId";
import { EMAIL_RE } from "../../profile/profileStore";
import { t } from "../../i18n/i18n";

// P2: вкладка «Участники». Приглашение по @id добавляет сразу; по почте — ссылка на 7 дней, показывается один раз.
// Менять роли и удалять могут owner и architect (архитектор не трогает владельца); передать владение — только owner.

function InviteForm({ project }: { project: Project }) {
  const [invite, { isLoading }] = useInviteProjectMemberMutation();
  const [who, setWho] = useState("");
  const [role, setRole] = useState<AssignableRole>("engineer");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [copied, setCopied] = useState(false);
  const raw = who.trim();
  const isEmail = raw.includes("@") && !raw.startsWith("@");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setCopied(false);
    if (isEmail && !EMAIL_RE.test(raw)) return setError(t("Введите почту в формате name@example.com."));
    if (!isEmail && !HANDLE_RE.test(normHandle(raw))) return setError(t("От 3 до 20 символов: латинские буквы, цифры и «_»."));
    try {
      const res = await invite(isEmail ? { projectId: project.id, email: raw, role } : { projectId: project.id, handle: normHandle(raw), role }).unwrap();
      setResult(res);
      setWho("");
    } catch (err) {
      setError(errorText(err, "Не удалось пригласить. Попробуйте ещё раз."));
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`${card} mb-4 sm:p-5`}>
      <h3 className="mb-1 flex items-center gap-2 text-sm font-medium text-ink"><UserPlus className="h-4 w-4 text-muted" />{t("Пригласить участника")}</h3>
      <p className="mb-3 text-xs text-muted">{t("По @id человек добавится сразу. По почте получите ссылку-приглашение на 7 дней — отправьте её сами: писем платформа пока не шлёт.")}</p>
      <form noValidate onSubmit={(e) => void submit(e)} data-testid="invite-form" className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">{isEmail ? <Mail className="h-4 w-4" /> : <AtSign className="h-4 w-4" />}</span>
          <input value={who} onChange={(e) => { setWho(e.target.value); setError(null); }} aria-label={t("@id или почта")} aria-invalid={Boolean(error)}
            placeholder={t("@id или почта")} autoComplete="off" className={`${field} pl-9`} />
        </div>
        <SelectBox value={role} onChange={(e) => setRole(e.target.value as AssignableRole)} aria-label={t("Роль")} wrapperClassName="sm:w-44">
          {ASSIGNABLE.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
        </SelectBox>
        <button type="submit" disabled={isLoading || !raw} className={`${primary} h-11`}>{isEmail ? t("Создать ссылку") : t("Пригласить")}</button>
      </form>
      <p className="mt-2 text-xs text-muted">{roleHint(role)}</p>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      {result?.member && (
        <p role="status" data-testid="invite-added" className="mt-3 flex items-center gap-2 rounded-xl bg-success-soft p-3 text-sm text-ink">
          <Check className="h-4 w-4 shrink-0 text-success" />
          {t("@{handle} добавлен в проект как {role}.", { handle: result.member.user.handle, role: roleLabel(result.member.role).toLowerCase() })}
        </p>
      )}
      {result?.invite && (
        <div role="status" data-testid="invite-link" className="mt-3 rounded-xl bg-accent-soft p-3 text-sm text-ink">
          <p className="mb-2 flex items-start gap-2"><Link2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
            {t("Ссылка для {email} действует до {date}. Она показывается один раз — скопируйте её сейчас.", { email: result.invite.email_masked, date: fmtDate(result.invite.expires_at) })}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={result.invite_url} onFocus={(e) => e.target.select()} aria-label={t("Ссылка-приглашение")} className={`${field} h-9 font-mono text-xs sm:text-xs`} />
            <button type="button" data-action="copy-link" onClick={() => void copy(result.invite_url)} className={`${primary} h-9 shrink-0`}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t("Скопировано") : t("Скопировать ссылку")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MemberRow({ project, member, myId }: { project: Project; member: ProjectMember; myId?: string }) {
  const navigate = useNavigate();
  const archived = project.status === "archived";
  const rights = can(project.my_role, archived);
  const isMe = sameUserId(member.user.id, myId);
  const manage = rights.manageMember(member.role, isMe);
  const [changeRole, changing] = useChangeProjectMemberRoleMutation();
  const [remove, removing] = useRemoveProjectMemberMutation();
  const [transfer, transferring] = useTransferProjectMutation();
  const [ask, setAsk] = useState<null | "remove" | "leave" | "transfer">(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setError(null);
    try {
      await fn();
      setAsk(null);
      after?.();
    } catch (err) {
      setError(errorText(err));
      setAsk(null);
    }
  };

  const confirmText = ask === "remove" ? t("Убрать @{handle} из проекта? Его объекты останутся в проекте.", { handle: member.user.handle })
    : ask === "leave" ? t("Выйти из проекта? Вернуться можно только по новому приглашению.")
    : t("Передать владение @{handle}? Вы станете архитектором.", { handle: member.user.handle });

  return (
    <li data-testid="project-member" data-handle={member.user.handle} data-role={member.role} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <UserDot user={member.user} />
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink">
            <span className="truncate">@{member.user.handle}</span>
            {member.role === "owner" && <Crown aria-label={t("Владелец")} className="h-3.5 w-3.5 shrink-0 text-warning" />}
            {isMe && <span className="shrink-0 rounded-full bg-panel-3 px-1.5 text-[11px] font-normal text-muted">{t("вы")}</span>}
          </p>
          <p className="truncate text-xs text-muted">{member.user.name ?? ""}{member.user.name ? " · " : ""}{t("с {date}", { date: fmtDate(member.created_at) })}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {manage ? (
          <SelectBox variant="pill" value={member.role} disabled={changing.isLoading} aria-label={t("Роль @{handle}", { handle: member.user.handle })} data-action="role"
            onChange={(e) => void run(() => changeRole({ projectId: project.id, userId: member.user.id, role: e.target.value as AssignableRole }).unwrap())}>
            {ASSIGNABLE.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </SelectBox>
        ) : (
          <RoleBadge role={member.role} />
        )}
        {!ask && rights.admin && !archived && !isMe && member.role !== "owner" && (
          <button type="button" data-action="transfer" onClick={() => setAsk("transfer")} className={secondary}><Crown className="h-3.5 w-3.5" />{t("Сделать владельцем")}</button>
        )}
        {!ask && manage && <button type="button" data-action="remove-member" onClick={() => setAsk("remove")} className={`${secondary} text-danger hover:bg-danger-soft`}>{t("Убрать")}</button>}
        {!ask && isMe && rights.leave && <button type="button" data-action="leave" onClick={() => setAsk("leave")} className={secondary}><LogOut className="h-3.5 w-3.5" />{t("Выйти из проекта")}</button>}
      </div>
      {ask && (
        <div role="group" data-testid="member-confirm" className="flex flex-wrap items-center gap-2 rounded-xl bg-danger-soft px-3 py-2 text-xs text-ink sm:basis-full">
          <span className="min-w-0 flex-1">{confirmText}</span>
          <button type="button" disabled={removing.isLoading || transferring.isLoading} className={danger}
            onClick={() => void (ask === "transfer"
              ? run(() => transfer({ id: project.id, userId: member.user.id }).unwrap())
              : run(() => remove({ projectId: project.id, userId: member.user.id }).unwrap(), ask === "leave" ? () => navigate("/projects?tab=member") : undefined))}>
            {ask === "remove" ? t("Убрать") : ask === "leave" ? t("Покинуть проект") : t("Передать")}
          </button>
          <button type="button" onClick={() => setAsk(null)} className={secondary}>{t("Отмена")}</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger sm:basis-full">{error}</p>}
    </li>
  );
}

function InviteRow({ project, invite }: { project: Project; invite: ProjectInvite }) {
  const [revoke, { isLoading }] = useRevokeProjectInviteMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <li data-testid="project-invite" className="flex flex-wrap items-center gap-3 px-3 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel-3 text-muted"><Clock className="h-4 w-4" /></span>
      <div className="min-w-[10rem] flex-1">
        <p className="truncate text-sm font-medium text-ink">{invite.email_masked}</p>
        <p className="text-xs text-muted">{t("{role} · ждёт принятия до {date}", { role: roleLabel(invite.role), date: fmtDate(invite.expires_at) })}</p>
      </div>
      <button type="button" data-action="revoke" disabled={isLoading || project.status === "archived"} className={secondary}
        onClick={() => void revoke({ projectId: project.id, inviteId: invite.id }).unwrap().catch((err) => setError(errorText(err)))}>
        {t("Отозвать приглашение")}
      </button>
      {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
    </li>
  );
}

export default function ProjectMembers({ project, myId }: { project: Project; myId?: string }) {
  const rights = can(project.my_role, project.status === "archived");
  const { data, isLoading, isError } = useGetProjectMembersQuery(project.id);
  const members = [...(data?.items ?? [])].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  const invites = data?.invites ?? [];

  return (
    <div>
      {rights.manageMembers && <InviteForm project={project} />}
      {!rights.manageMembers && (
        <p data-testid="members-readonly" className="mb-3 text-sm text-muted">{t("Приглашать участников и менять роли могут владелец и архитекторы проекта.")}</p>
      )}
      {isLoading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>}
      {isError && <p role="alert" className="text-sm text-danger">{t("Не удалось загрузить участников.")}</p>}
      {members.length > 0 && (
        <ul className={`${card} divide-y divide-line p-1`}>
          {members.map((m) => <MemberRow key={m.user.id} project={project} member={m} myId={myId} />)}
        </ul>
      )}
      {invites.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 text-sm font-medium text-ink">{t("Приглашения по почте")}</h3>
          <ul className={`${card} divide-y divide-line p-1`}>
            {invites.map((i) => <InviteRow key={i.id} project={project} invite={i} />)}
          </ul>
        </>
      )}
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">{t("Что может каждая роль")}</summary>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {ROLES.map((r) => (
            <div key={r} className="rounded-xl bg-panel p-3 ring-1 ring-line/70">
              <dt><RoleBadge role={r} /></dt>
              <dd className="mt-1.5 text-xs text-ink-2">{roleHint(r)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
