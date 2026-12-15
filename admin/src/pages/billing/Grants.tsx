import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { api, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { fmtDateTime } from "../../format";
import { FALLBACK_PLANS, GRANT_KIND, GRANT_STATUS, billingErrorText, idemKey, rub, type Grant, type GrantKind, type Page, type PlansOut } from "../../billing";
import type { AdminUser, UserList } from "../../types";
import ReasonModal from "../../components/ReasonModal";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Forbidden, PageHeader, Spinner, inputCls } from "../../components/ui";
import { BillingTabs } from "./common";
import { useBilling } from "./ctx";

const clamp = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));

export function UserPicker({ value, onChange }: { value: AdminUser | null; onChange: (u: AdminUser | null) => void }) {
  const [q, setQ] = useState("");
  const onSearch = useCallback((v: string) => setQ(v), []);
  const { data, loading } = useApi<UserList>(q.trim().length >= 2 ? buildPath("/admin/users", { q: q.trim(), limit: 6 }) : null);
  if (value)
    return (
      <div className="flex min-w-0 items-center gap-2 rounded-xl border border-line-strong px-3 py-2 text-sm">
        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium text-ink">{value.email}</span>
          {value.name && <span className="text-muted"> · {value.name}</span>}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          Сменить
        </Button>
      </div>
    );
  return (
    <div>
      <SearchInput value={q} onChange={onSearch} placeholder="Почта или имя пользователя" />
      {loading && <p className="mt-1 text-xs text-muted">Ищем…</p>}
      {data && (
        <ul className="mt-1 divide-y divide-line overflow-hidden rounded-xl border border-line" aria-label="Найденные пользователи">
          {data.items.length === 0 && <li className="px-3 py-2 text-sm text-muted">Никого не нашли</li>}
          {data.items.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => onChange(u)} className="block w-full min-w-0 truncate px-3 py-2 text-left text-sm hover:bg-panel-2">
                <span className="font-medium text-ink">{u.email}</span>
                {u.name && <span className="text-muted"> · {u.name}</span>}
                {u.status === "blocked" && <span className="text-danger"> · заблокирован</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GrantForm({ onDone }: { onDone: () => void }) {
  const { status } = useBilling();
  const plansQ = useApi<PlansOut>("/admin/billing/plans");
  const cat = plansQ.data?.plans?.length ? plansQ.data : plansQ.error ? FALLBACK_PLANS : null;
  const paid = cat?.plans.filter((p) => p.paid) ?? [];
  const pack = cat?.addons?.find((a) => a.id === "generation_pack");
  const seat = cat?.addons?.find((a) => a.id === "bureau_seat");
  const [user, setUser] = useState<AdminUser | null>(null);
  const [kind, setKind] = useState<GrantKind>("plan");
  const [plan, setPlan] = useState("");
  const [periods, setPeriods] = useState("1");
  const [quantity, setQuantity] = useState("1");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<Grant | null>(null);
  const [key, setKey] = useState(idemKey);
  const planId = plan || paid.find((p) => p.id === "pro")?.id || paid[0]?.id || "";
  const offer = paid.find((p) => p.id === planId);
  const maxQ = kind === "addon" ? 50 : 1000;
  const nP = clamp(periods, 1, 12);
  const nQ = clamp(quantity, 1, maxQ);
  const what =
    kind === "plan"
      ? `тариф «${offer?.title ?? planId}» на ${nP} × ${offer?.period_days ?? 30} дн.`
      : kind === "generation_pack"
        ? `${nQ} шт. генераций (пакет, срок 12 месяцев)`
        : `${nQ} доп. мест${nQ === 1 ? "о" : ""} «Бюро»`;
  const twoKeys = !!status.grant_two_keys;

  return (
    <Card title="Начислить вручную">
      {!cat && !plansQ.error ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-ink-2">Пользователь</span>
            <UserPicker value={user} onChange={setUser} />
          </div>
          <div role="radiogroup" aria-label="Что начислить" className="flex flex-wrap gap-1.5">
            {(Object.keys(GRANT_KIND) as GrantKind[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium ${kind === k ? "bg-accent-soft text-accent-text ring-1 ring-accent/40" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"}`}
              >
                {GRANT_KIND[k]}
              </button>
            ))}
          </div>
          {kind === "plan" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <Field label="Тариф">
                <select aria-label="Тариф" className={`${selectCls} w-full`} value={planId} onChange={(e) => setPlan(e.target.value)}>
                  {paid.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} · {rub(p.price_rub)}{p.periods && p.periods > 1 ? ` / ${p.periods} × ${p.period_days} дн.` : ` / ${p.period_days ?? 30} дн.`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Периодов (1–12)">
                <input aria-label="Периодов" type="number" min={1} max={12} className={inputCls} value={periods} onChange={(e) => setPeriods(e.target.value)} />
              </Field>
            </div>
          ) : (
            <Field label={kind === "addon" ? `Мест (1–${maxQ})` : "Генераций (1–1000)"} hint={kind === "generation_pack" ? `Обычный пакет: ${pack?.generations ?? 10} генераций за ${rub(pack?.price_rub ?? 290)}. Срок — 12 месяцев.` : `Только для команды на тарифе «Бюро». Место: ${rub(seat?.price_rub ?? 5382)} / 30 дн., +${seat?.generations ?? 150} генераций`}>
              <input aria-label="Количество" type="number" min={1} max={maxQ} className={`${inputCls} sm:w-40`} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Field>
          )}
          {plansQ.error && <p className="text-xs text-muted">Каталог тарифов недоступен — показан встроенный список (plans.json v2).</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={!user} onClick={() => setConfirm(true)}>
              Начислить…
            </Button>
            {!user && <span className="text-xs text-muted">Сначала выберите пользователя</span>}
          </div>
          {done && (
            <p className="rounded-xl bg-success-soft px-3 py-2 text-sm text-success" role="status">
              {done.status === "pending" ? "Начисление создано и ждёт подтверждения второго сотрудника" : "Начислено"}: {done.user_email} — {GRANT_KIND[done.kind]}
            </p>
          )}
        </div>
      )}
      {confirm && user && (
        <ReasonModal
          title="Подтвердить начисление"
          description={`${user.email}: ${what}. Начисление бесплатное, пишется как платёж «Ручное начисление» на ${rub(0)}.${twoKeys ? " Вступит в силу после подтверждения другим сотрудником." : ""}`}
          confirmLabel="Начислить"
          minLength={10}
          hint="Не короче 10 символов: номер обращения, договор, компенсация. Пишется в журнал (billing.grant)."
          onSubmit={async (reason) => {
            try {
              const body = kind === "plan" ? { user_id: user.id, kind, plan: planId, periods: nP, reason } : { user_id: user.id, kind, quantity: nQ, reason };
              const g = await api<Grant>("/admin/billing/grants", { method: "POST", body, headers: { "Idempotency-Key": key } });
              setDone(g);
              setUser(null);
              setKey(idemKey());
            } catch (e) {
              throw new Error(billingErrorText(e), { cause: e });
            }
            onDone();
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </Card>
  );
}

function GrantRow({ g, onChanged }: { g: Grant; onChanged: () => void }) {
  const { can, me } = useBilling();
  const [confirming, setConfirming] = useState(false);
  const mine = !!me && g.actor_email === me.email;
  const what = g.kind === "plan" ? `${g.plan?.toUpperCase()} · ${g.periods ?? 1} пер.` : `${g.quantity ?? "—"} шт.`;
  return (
    <li className="min-w-0 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate font-medium text-ink">{g.user_email ?? g.user_id}</span>
        <span className="text-ink-2">
          {GRANT_KIND[g.kind]}: {what}
        </span>
        {g.status && <Badge tone={GRANT_STATUS[g.status][1]}>{GRANT_STATUS[g.status][0]}</Badge>}
        <span className="ml-auto text-xs text-muted">{fmtDateTime(g.created_at)}</span>
      </div>
      <p className="mt-0.5 break-words text-xs text-muted">
        {g.actor_email ?? "—"}
        {g.confirmed_by && ` · подтвердил ${g.confirmed_by}`} · {g.reason}
        {g.payment_id && (
          <>
            {" · "}
            <Link className="text-accent-text hover:underline" to={`/billing/payments/${encodeURIComponent(g.payment_id)}`}>
              платёж
            </Link>
          </>
        )}
      </p>
      {g.status === "pending" && can.grant_confirm && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" disabled={mine} onClick={() => setConfirming(true)}>
            Подтвердить (второй ключ)
          </Button>
          {mine && <span className="text-xs text-muted">Начисление создали вы — подтвердить должен другой сотрудник</span>}
        </div>
      )}
      {confirming && (
        <ReasonModal
          title="Подтвердить начисление"
          description={`${g.user_email}: ${GRANT_KIND[g.kind]} ${what}. Создал ${g.actor_email}: «${g.reason}».`}
          confirmLabel="Подтвердить"
          minLength={10}
          hint="Пишется в журнал (billing.grant_confirm)."
          onSubmit={async (reason) => {
            try {
              await api(`/admin/billing/grants/${encodeURIComponent(g.id)}/confirm`, { method: "POST", body: { reason } });
            } catch (e) {
              throw new Error(billingErrorText(e), { cause: e });
            }
            onChanged();
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </li>
  );
}

/** Ручное начисление тарифа, пакета или места «Бюро» — с причиной в журнал. Роль — по can.grant. */
export default function Grants() {
  const { can } = useBilling();
  const { data, error, loading, reload } = useApi<Page<Grant>>(can.grant ? buildPath("/admin/billing/grants", { limit: 50 }) : null);
  if (!can.grant) return <Forbidden />;
  return (
    <>
      <PageHeader title="Платежи" subtitle="Ручное начисление: компенсации, договоры, тесты. Без оплаты, с причиной в журнале действий." />
      <BillingTabs />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <GrantForm onDone={reload} />
        <Card title="История начислений" bodyClassName="" className="min-w-0">
          {error && (
            <div className="p-4">
              <ErrorBox error={billingErrorText(error)} onRetry={reload} />
            </div>
          )}
          {loading && !data && <Spinner />}
          {data && data.items.length === 0 && <Empty>Ручных начислений не было.</Empty>}
          {data && data.items.length > 0 && (
            <ul className="divide-y divide-line">
              {data.items.map((g) => (
                <GrantRow key={g.id} g={g} onChanged={reload} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
