import { useState } from "react";
import { ApiError, api } from "../../api";
import { idemKey } from "../../billing";
import { GRANT_AMOUNT_MAX, creditErrorText, credits, signed, type CreditGrantRequest, type CreditGrantResponse, type GrantDirection, type GrantKind } from "../../credits";
import type { AdminUser } from "../../types";
import ReasonModal from "../../components/ReasonModal";
import { Button, Card, Field, PageHeader, inputCls } from "../../components/ui";
import { UserPicker } from "../billing/Grants";
import { CreditsTabs } from "./common";

type Owner = "user" | "team";
const pill = (on: boolean) =>
  `inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium ${on ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"}`;

function Pills<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string, boolean?][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([v, text, disabled]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onChange(v)} className={`${pill(value === v)} disabled:opacity-40`}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Начисление и корректировка кредитов (5.3): причина 3–500, код 2FA, request_id для идемпотентности. finance и superadmin. */
export default function Grant() {
  const [owner, setOwner] = useState<Owner>("user");
  const [user, setUser] = useState<AdminUser | null>(null);
  const [teamId, setTeamId] = useState("");
  const [kind, setKind] = useState<GrantKind>("bonus");
  const [direction, setDirection] = useState<GrantDirection>("credit");
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("");
  const [totp, setTotp] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [requestId, setRequestId] = useState(idemKey);
  const [done, setDone] = useState<CreditGrantResponse | null>(null);

  const value = Number(amount.replace(",", "."));
  const amountOk = Number.isFinite(value) && value > 0 && value < GRANT_AMOUNT_MAX;
  const recipient = owner === "user" ? user?.email : teamId.trim() ? `команда ${teamId.trim()}` : null;
  const debit = kind === "adjust" && direction === "debit";
  const nDays = days.trim() ? Math.max(1, Math.round(Number(days) || 0)) : null;
  const ready = !!recipient && amountOk;

  const pickKind = (k: GrantKind) => {
    setKind(k);
    if (k === "bonus") setDirection("credit");
  };

  const what = `${debit ? "списать" : "начислить"} ${credits(value)} кредитов (${kind === "bonus" ? "бонус" : "корректировка"})${!debit && nDays ? `, срок ${nDays} дн.` : !debit ? ", бессрочно" : ""}`;

  return (
    <>
      <PageHeader title="Кредиты" subtitle="Ручное начисление и корректировка: компенсации, пилоты, исправление ошибок. С причиной и кодом 2FA, пишется в журнал действий." />
      <CreditsTabs />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Начислить или списать">
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="block text-[13px] font-medium text-ink-2">Получатель</span>
              <Pills<Owner> label="Получатель" value={owner} onChange={setOwner} options={[["user", "Пользователь"], ["team", "Команда «Бюро»"]]} />
              {owner === "user" ? (
                <UserPicker value={user} onChange={setUser} />
              ) : (
                <input aria-label="ID команды" className={inputCls} placeholder="team_id" value={teamId} onChange={(e) => setTeamId(e.target.value)} />
              )}
            </div>
            <div className="space-y-2">
              <span className="block text-[13px] font-medium text-ink-2">Вид</span>
              <Pills<GrantKind> label="Вид" value={kind} onChange={pickKind} options={[["bonus", "Бонус"], ["adjust", "Корректировка"]]} />
              <Pills<GrantDirection>
                label="Направление"
                value={direction}
                onChange={setDirection}
                options={[["credit", "Начислить"], ["debit", "Списать", kind === "bonus"]]}
              />
              {kind === "bonus" && <p className="text-xs text-muted">Списывать можно только корректировкой.</p>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Сумма, кредитов">
                <input aria-label="Сумма" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Например, 5000" />
              </Field>
              {!debit && (
                <Field label="Срок, дней" hint="Пусто — бессрочно">
                  <input aria-label="Срок, дней" type="number" min={1} className={inputCls} value={days} onChange={(e) => setDays(e.target.value)} />
                </Field>
              )}
            </div>
            {amount && !amountOk && <p className="text-xs text-danger">Сумма должна быть больше нуля и меньше 100 000 000 000.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant={debit ? "danger" : "primary"} disabled={!ready} onClick={() => setConfirm(true)} data-testid="credits-grant-open">
                {debit ? "Списать…" : "Начислить…"}
              </Button>
              {!recipient && <span className="text-xs text-muted">Сначала выберите получателя</span>}
            </div>
            {done && (
              <p className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success" role="status" data-testid="credits-grant-done">
                {done.created ? "Готово" : "Этот запрос уже выполнен — повтор не создал новой записи"}: {signed(done.entry.amount)} на счёт {done.entry.account_id}. Доступно теперь:{" "}
                {credits(done.balance.available)}.
              </p>
            )}
          </div>
        </Card>
        <Card title="Как это работает">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
            <li>Бонус и начисление корректировкой создают новую партию; списание забирает из доступного остатка в порядке партий.</li>
            <li>Нужны причина (3–500 символов) и код из приложения 2FA. Служебный токен начислять не может.</li>
            <li>Повтор того же запроса не начислит второй раз.</li>
            <li>Всё пишется в журнал кредитов и журнал действий администраторов.</li>
          </ul>
        </Card>
      </div>
      {confirm && recipient && (
        <ReasonModal
          title={debit ? "Подтвердить списание" : "Подтвердить начисление"}
          description={`${recipient}: ${what}${what.endsWith(".") ? "" : "."}`}
          confirmLabel={debit ? "Списать" : "Начислить"}
          danger={debit}
          minLength={3}
          hint="От 3 до 500 символов: номер обращения, договор, компенсация. Пишется в журнал (credits.grant)."
          extra={
            <div className="mb-4">
              <Field label="Код 2FA" hint="6 цифр из приложения-аутентификатора">
                <input
                  aria-label="Код 2FA"
                  className={`${inputCls} w-40 text-center font-mono tracking-[0.3em]`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </Field>
            </div>
          }
          onSubmit={async (reason) => {
            if (totp.length !== 6) throw new Error("Введите 6-значный код из приложения 2FA.");
            const target = owner === "user" && user ? { user_id: user.id } : { team_id: teamId.trim() };
            const body: CreditGrantRequest = {
              ...target,
              amount: value,
              kind,
              direction,
              ...(!debit && nDays ? { expires_in_days: nDays } : {}),
              reason,
              request_id: requestId,
              totp_code: totp,
            };
            try {
              const r = await api<CreditGrantResponse>("/admin/credits/grant", { method: "POST", body });
              setDone(r);
              setAmount("");
              setDays("");
              setRequestId(idemKey());
            } catch (e) {
              // Номер уже занят запросом с другим телом — следующий клик уйдёт новым запросом (оператор сперва сверяется с журналом)
              if (e instanceof ApiError && e.code === "credits_request_conflict") setRequestId(idemKey());
              throw new Error(creditErrorText(e), { cause: e });
            } finally {
              setTotp("");
            }
          }}
          onClose={() => {
            setConfirm(false);
            setTotp("");
          }}
        />
      )}
    </>
  );
}
