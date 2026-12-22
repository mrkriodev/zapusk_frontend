import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, Crown, LogIn, UserPlus, Users } from "lucide-react";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { getLang, getLocale, t } from "../../i18n/i18n";
import { useAddTeamMemberMutation, useGetTeamQuery, useRemoveTeamMemberMutation, type Team, type TeamMember, type TeamSeatLimits } from "../../api/repository/TeamApi";

// Тарифы v2: команда тарифа «Бюро» — места и приглашения (GET/POST/DELETE /account/team…).
// Общий доступ к файлам команды здесь не делаем: у бэкенда shared_files_available=false.

const primary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-60";
const secondary = "inline-flex items-center justify-center gap-1.5 rounded-full bg-panel-2 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60";

const detailCode = (e: unknown): string | null => {
  const d = (e as { data?: { detail?: { code?: string } | string } } | null)?.data?.detail;
  return typeof d === "string" ? d : d?.code ?? null;
};

const ADD_ERRORS: Record<string, string> = {
  team_owner_only: "Приглашать участников может только владелец команды.",
  user_not_found: "Пользователь с таким email не найден. Попросите его сначала зарегистрироваться в ЗАПУСК.",
  team_seats_exhausted: "Свободных мест в команде нет.",
  already_in_team: "Этот пользователь уже состоит в команде.",
};

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleDateString(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");

const fmt = (n: number) => new Intl.NumberFormat(getLocale()).format(n);
const compact = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);

// Склонение «генерация», как на странице тарифа: по-русски три формы, в en/zh — одна или «много»
const GENERATIONS: Record<"one" | "few" | "many", string> = {
  one: "{n} генерация модели за период",
  few: "{n} генерации моделей за период",
  many: "{n} генераций моделей за период",
};
function generationsLabel(n: number): string {
  const lang = getLang();
  const form = new Intl.PluralRules(lang === "ru" ? "ru-RU" : lang).select(n);
  const key = lang === "ru" ? (form === "one" ? "one" : form === "few" ? "few" : "many") : form === "one" ? "one" : "many";
  return t(GENERATIONS[key], { n: fmt(n) });
}

/** limits_per_seat { generations, llm_tokens } → строки; null у ключа — без лимита, нет ключа — не показываем */
function seatLimits(limits: TeamSeatLimits | null | undefined): string[] {
  if (!limits || typeof limits !== "object") return [];
  const out: string[] = [];
  if ("generations" in limits) out.push(typeof limits.generations === "number" ? generationsLabel(limits.generations) : t("Генерации без лимита"));
  if ("llm_tokens" in limits) out.push(typeof limits.llm_tokens === "number" ? t("{n} токенов ИИ-инженера за период", { n: compact(limits.llm_tokens) }) : t("Токены без лимита"));
  return out;
}

function Seats({ team }: { team: Team }) {
  const pct = team.seats ? Math.min(100, Math.round((100 * team.seats_used) / team.seats)) : 0;
  const limits = seatLimits(team.limits_per_seat);
  return (
    <div data-testid="team-seats" className="rounded-2xl bg-panel p-4 ring-1 ring-line/70">
      <p className="text-sm text-muted">{t("Места в команде")}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">
        {t("{used} из {seats}", { used: team.seats_used, seats: team.seats })}
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-panel-3" aria-hidden>
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <ul className="mt-4 space-y-1.5 text-sm text-ink-2">
        {limits.length > 0 && (
          <li data-testid="team-limits" className="flex gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} />
            <span>{t("На каждое место: {limits}", { limits: limits.join(getLang() === "zh" ? "，" : ", ") })}</span>
          </li>
        )}
        {team.priority_queue && <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} />{t("Приоритетная очередь генерации")}</li>}
        {team.shared_files && (
          <li data-testid="team-shared-files" className="flex gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} />
            {team.shared_files_available ? t("Общие «Мои файлы» команды") : t("Общие «Мои файлы» команды — скоро")}
          </li>
        )}
      </ul>
    </div>
  );
}

function InviteForm({ team }: { team: Team }) {
  const [email, setEmail] = useState("");
  const [add, added] = useAddTeamMemberMutation();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const full = team.seats_used >= team.seats;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!value) return;
    setMessage(null);
    try {
      await add(value).unwrap();
      setEmail("");
      setMessage({ ok: true, text: t("{email} добавлен в команду.", { email: value }) });
    } catch (err) {
      const code = detailCode(err);
      setMessage({ ok: false, text: t(ADD_ERRORS[code ?? ""] ?? "Не удалось добавить участника. Попробуйте позже.") });
    }
  };
  return (
    <form data-testid="team-invite" onSubmit={submit} className="rounded-2xl bg-panel p-4 ring-1 ring-line/70">
      <label htmlFor="team-invite-email" className="text-sm font-medium text-ink">{t("Добавить участника")}</label>
      <p className="mt-0.5 text-xs text-muted">{t("Участник должен быть зарегистрирован в ЗАПУСК. Укажите email его аккаунта.")}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input id="team-invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={full}
          placeholder="name@company.ru" autoComplete="off"
          className="min-w-0 flex-1 rounded-full bg-card px-4 py-2 text-sm text-ink ring-1 ring-line placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60" />
        <button type="submit" disabled={full || added.isLoading || !email.trim()} className={primary}>
          <UserPlus className="h-4 w-4" strokeWidth={1.8} />{t("Добавить")}
        </button>
      </div>
      {full && <p className="mt-2 text-xs text-muted">{t("Все места заняты. Чтобы добавить участника, освободите место.")}</p>}
      {message && (
        <p role={message.ok ? "status" : "alert"} data-testid="team-invite-message" className={`mt-2 text-xs ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>
      )}
    </form>
  );
}

function MemberRow({ member, canRemove }: { member: TeamMember; canRemove: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [remove, removed] = useRemoveTeamMemberMutation();
  const [error, setError] = useState<string | null>(null);
  const owner = member.role === "owner";
  const doRemove = async () => {
    setError(null);
    try {
      await remove(member.user_id).unwrap();
    } catch (err) {
      setError(detailCode(err) === "team_owner_seat" ? t("Место владельца освободить нельзя.") : t("Не удалось убрать участника. Попробуйте позже."));
      setConfirm(false);
    }
  };
  return (
    <li data-testid="team-member" data-role={member.role} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
        {owner ? <Crown className="h-4 w-4" strokeWidth={1.8} /> : <Users className="h-4 w-4" strokeWidth={1.8} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{member.email}</p>
        <p className="text-xs text-muted">{owner ? t("Владелец") : t("Участник")} · {t("с {date}", { date: formatDate(member.added_at) })}</p>
      </div>
      {canRemove && !owner && (confirm ? (
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-ink-2">{t("Убрать из команды?")}</span>
          <button type="button" onClick={doRemove} disabled={removed.isLoading} className={`${secondary} bg-danger-soft text-danger hover:bg-danger-soft`}>{t("Убрать")}</button>
          <button type="button" onClick={() => setConfirm(false)} className={secondary}>{t("Отмена")}</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} aria-label={t("Убрать {email} из команды", { email: member.email })} className={secondary}>{t("Убрать")}</button>
      ))}
      {error && <p role="alert" className="basis-full text-xs text-danger">{error}</p>}
    </li>
  );
}

export default function TeamPage() {
  const { token } = useAuth();
  const team = useGetTeamQuery(undefined, { skip: !token });
  const notInTeam = (team.error as { status?: number } | undefined)?.status === 404;

  return (
    <Layout liftContent={false}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h1 className={ACCOUNT_H1}>{t("Команда")}</h1>
          <p className={ACCOUNT_INTRO}>{t("Места и участники команды на тарифе «Бюро».")}</p>

          {!token && (
            <div data-testid="team-login" className="mt-6 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
              <p className="text-sm text-ink">{t("Войдите, чтобы управлять командой.")}</p>
              <button type="button" onClick={() => authStore.openDialog("login")} className={`${primary} mt-3`}><LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войти")}</button>
            </div>
          )}

          {token && team.isLoading && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}

          {token && notInTeam && (
            <div data-testid="team-empty" className="mt-6 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
              <p className="font-medium text-ink">{t("Вы пока не в команде")}</p>
              <p className="mt-1 text-sm text-ink-2">{t("Команда появляется после оплаты тарифа «Бюро»: 5 мест, лимиты на каждое место и приоритетная очередь.")}</p>
              <Link to="/account/plan" className={`${primary} mt-3`}>{t("Тарифный план")}</Link>
            </div>
          )}

          {token && team.isError && !notInTeam && (
            <div role="alert" data-testid="team-error" className="mt-6 flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-ink ring-1 ring-warning/30">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.7} />
              <div>
                <p className="font-medium">{t("Не удалось загрузить команду")}</p>
                <button type="button" onClick={() => team.refetch()} className="mt-2 font-medium text-accent-text hover:underline">{t("Повторить")}</button>
              </div>
            </div>
          )}

          {token && team.data && (
            <div className="mt-5 space-y-4">
              <Seats team={team.data} />
              {team.data.is_owner ? <InviteForm team={team.data} /> : (
                <p data-testid="team-not-owner" className="rounded-2xl bg-panel-2 p-4 text-sm text-ink-2">{t("Участников добавляет и убирает владелец команды.")}</p>
              )}
              <section aria-label={t("Участники")} className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
                <h2 className="px-4 pt-4 text-sm font-medium text-ink">{t("Участники")}</h2>
                <ul data-testid="team-members" className="divide-y divide-line/70">
                  {team.data.members.map((m) => <MemberRow key={m.user_id} member={m} canRemove={team.data!.is_owner} />)}
                </ul>
              </section>
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
}
