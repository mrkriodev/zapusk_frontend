import { useState } from "react";
import { Check, Copy, LogOut, Trash2, UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { t } from "../../i18n/i18n";
import { errorDetail, useCreateInviteMutation, useRemoveMemberMutation, useRevokeInviteMutation, useUpdateMemberRoleMutation } from "../../api/repository/FactoryApi";
import type { Org, OrgRole } from "../../types/apiTypes/FactoryTypes";
import { ROLES, ROLE_HINT, ROLE_LABEL, emailValid, factoryErrorText } from "./factory";
import { fmtDate } from "./util";
import { Btn, Notice, Pill, Select, TextInput } from "./ui";
import SelectBox from "../../components/SelectBox";

/** Ссылка-приглашение с сервера относительная: добавляем адрес сайта */
const absLink = (link: string) => (/^https?:/.test(link) ? link : `${window.location.origin}${link.startsWith("/") ? "" : "/"}${link}`);

export default function MembersBlock({ org }: { org: Org }) {
  const navigate = useNavigate();
  const manage = org.available_actions.includes("manage_members");
  const canInvite = org.available_actions.includes("invite");
  const [updateRole] = useUpdateMemberRoleMutation();
  const [remove] = useRemoveMemberMutation();
  const [invite, inv] = useCreateInviteMutation();
  const [revoke] = useRevokeInviteMutation();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("manager");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const pending = (org.invites ?? []).filter((i) => i.status === "pending");

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(factoryErrorText(errorDetail(e).code));
    }
  };

  const sendInvite = async () => {
    setError(null);
    setLink(null);
    if (!emailValid(email.trim())) return setError(factoryErrorText("invalid_email"));
    try {
      const res = await invite({ id: org.id, email: email.trim(), role }).unwrap();
      setLink(absLink(res.link));
      setEmail("");
      setCopied(false);
    } catch (e) {
      setError(factoryErrorText(errorDetail(e).code));
    }
  };

  return (
    <div className="space-y-5">
      <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-card ring-1 ring-line/70">
        {org.members.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel-2 text-sm font-medium text-ink-2">{(m.name || m.email).slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-sm font-medium text-ink">
                {m.name || m.email} {m.is_me && <span className="font-normal text-muted">· {t("вы")}</span>}
              </p>
              <p className="truncate text-xs text-muted">{m.email} · {t("с {date}", { date: fmtDate(m.added_at) })}</p>
            </div>
            {manage && !m.is_me ? (
              <SelectBox variant="pill" aria-label={t("Роль {name}", { name: m.name || m.email })} value={m.role} onChange={(e) => act(() => updateRole({ id: org.id, userId: m.user_id, role: e.target.value as OrgRole }).unwrap())}>
                {ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}
              </SelectBox>
            ) : (
              <Pill tone={m.role === "owner" ? "bg-accent-soft text-accent-text" : "bg-panel-2 text-ink-2"}>{t(ROLE_LABEL[m.role])}</Pill>
            )}
            {(manage && !m.is_me) || (m.is_me && org.available_actions.includes("leave")) ? (
              confirm === m.user_id ? (
                <span className="flex items-center gap-1">
                  <Btn size="sm" onClick={() => setConfirm(null)}>{t("Отмена")}</Btn>
                  <Btn size="sm" variant="danger" onClick={() => act(async () => { await remove({ id: org.id, userId: m.user_id }).unwrap(); if (m.is_me) navigate("/factory"); })}>
                    {m.is_me ? t("Выйти") : t("Удалить")}
                  </Btn>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirm(m.user_id)} title={m.is_me ? t("Выйти из организации") : t("Удалить из организации")} aria-label={m.is_me ? t("Выйти из организации") : t("Удалить из организации")} className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                  {m.is_me ? <LogOut className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>

      <dl className="grid gap-2 text-xs text-muted sm:grid-cols-3">
        {ROLES.map((r) => (
          <div key={r} className="rounded-xl bg-panel-2/60 px-3 py-2">
            <dt className="font-medium text-ink-2">{t(ROLE_LABEL[r])}</dt>
            <dd>{t(ROLE_HINT[r])}</dd>
          </div>
        ))}
      </dl>

      {canInvite && (
        <div className="space-y-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70">
          <p className="flex items-center gap-2 text-[15px] font-medium text-ink"><UserPlus className="h-4 w-4 text-accent" />{t("Пригласить сотрудника")}</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
            <TextInput label={t("Почта")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.ru" />
            <Select label={t("Роль")} value={role} onChange={(e) => setRole(e.target.value as OrgRole)}>
              {ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}
            </Select>
            <Btn variant="primary" disabled={inv.isLoading || !email.trim()} onClick={sendInvite} className="w-full sm:w-auto">{t("Пригласить")}</Btn>
          </div>
          <p className="text-xs text-muted">{t("Приглашение действует 7 дней. Принять его можно только войдя с этой почтой.")}</p>
          {link && (
            <div className="space-y-2 rounded-xl bg-success-soft p-3 ring-1 ring-success/25">
              <p className="text-sm text-ink">{t("Приглашение создано. Отправьте ссылку сотруднику:")}</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 rounded-lg bg-card px-3 py-2 text-xs text-ink-2 ring-1 ring-line [overflow-wrap:anywhere]">{link}</code>
                <Btn size="sm" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); }}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? t("Скопировано") : t("Копировать")}
                </Btn>
              </div>
            </div>
          )}
          {pending.length > 0 && (
            <div>
              <p className="mb-2 text-sm text-muted">{t("Ждут ответа")}</p>
              <ul className="space-y-2">
                {pending.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 ring-1 ring-line/70">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{i.email}</span>
                    <Pill tone="bg-panel-2 text-ink-2">{t(ROLE_LABEL[i.role])}</Pill>
                    <span className="text-xs text-muted">{t("до {date}", { date: fmtDate(i.expires_at) })}</span>
                    <Btn size="sm" variant="ghost" onClick={() => act(() => revoke({ id: org.id, inviteId: i.id }).unwrap())}>{t("Отозвать")}</Btn>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}
