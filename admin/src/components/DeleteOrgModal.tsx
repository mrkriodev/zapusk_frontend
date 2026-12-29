import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import { fmtNum } from "../format";
import { FACTORY_AGENTS_ENABLED } from "../factoryAgents";
import type { OrgDeleteResult, OrgDeletionPreview } from "../factory";
import { Button, ErrorBox, Field, Modal, Spinner, inputCls } from "./ui";

const REASON_MIN = 3;
const REASON_MAX = 500;
const COUNTS: [string, string][] = [
  ["members", "Доступы сотрудников"],
  ["invites", "Приглашения"],
  ["files", "Документы"],
  ["checks", "Отметки проверок"],
  ["capabilities", "Строки паспорта"],
  ["notifications", "Уведомления"],
];
const KEPT: [string, string][] = [
  ["audit_entries", "Журнал админки"],
  ["agent_actions", "Журнал агента"],
];
const ERR: Record<string, string> = {
  totp_invalid: "Неверный код подтверждения",
  totp_required: "Введите 6-значный код из приложения 2FA",
  reason_required: "Укажите причину: от 3 до 500 символов",
  org_not_found: "Организация уже удалена",
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function Counts({ rows, data }: { rows: [string, string][]; data: Record<string, number> }) {
  const shown = rows.filter(([k]) => data[k] > 0);
  if (!shown.length) return <div className="text-muted">—</div>;
  return (
    <dl className="grid gap-1">
      {shown.map(([k, label]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt className="min-w-0 text-ink-2">{label}</dt>
          <dd className="tabular font-medium text-ink">{fmtNum(data[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Удаление организации-фабриканта (только superadmin): превью, препятствия, причина, ИНН, код 2FA. */
export default function DeleteOrgModal({ orgId, onClose, onDeleted }: { orgId: string; onClose: () => void; onDeleted: (name: string) => void }) {
  const path = `/admin/factory/orgs/${encodeURIComponent(orgId)}`;
  const { data: pv, error: pvError, loading, reload } = useApi<OrgDeletionPreview>(`${path}/deletion-preview`);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [totp, setTotp] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = pv ? pv.org.short_name || pv.org.legal_name : "";
  const byInn = pv?.confirm.kind === "inn";
  const mismatch = byInn ? "ИНН не совпадает" : "Название не совпадает";
  const confirmLabel = byInn ? "Введите ИНН организации" : "Введите полное название организации";
  const blocked = !pv || !pv.can_delete;
  const reasonOk = reason.trim().length >= REASON_MIN;
  const confirmOk = !!pv && norm(confirm) === norm(pv.confirm.value);
  const totpOk = totp.length === 6;

  const submit = async () => {
    setTouched(true);
    if (blocked || !reasonOk || !confirmOk || !totpOk) return;
    setBusy(true);
    setError(null);
    try {
      await api<OrgDeleteResult>(path, { method: "DELETE", body: { reason: reason.trim(), confirm: confirm.trim(), totp_code: totp } });
      onDeleted(name);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      if (code === "deletion_blocked") reload();
      if (code === "totp_invalid" || code === "totp_required") setTotp("");
      setError(code === "confirm_mismatch" ? mismatch : ERR[code] ?? (e instanceof Error ? e.message : String(e)));
      setBusy(false);
    }
  };

  const border = (bad: boolean) => inputCls.replace("border-line-strong", touched && bad ? "border-danger" : "border-line-strong");

  return (
    <Modal
      wide
      title={pv ? `Удалить «${name}»?` : "Удалить организацию"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="danger" onClick={submit} disabled={busy || blocked} data-testid="odel-confirm">
            {busy ? "Удаляем…" : "Удалить навсегда"}
          </Button>
        </>
      }
    >
      {!pv && loading && <Spinner label="Считаем, что будет удалено…" />}
      {pvError && !pv && <ErrorBox error={pvError} onRetry={reload} />}
      {pv && (
        <div className="grid gap-4 text-sm">
          <p className="text-ink-2">Организация и её данные будут удалены без возможности восстановления. Аккаунты сотрудников останутся.</p>

          {pv.blockers.length > 0 && (
            <section className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-3" data-testid="odel-blockers">
              <h3 className="mb-2 font-semibold text-danger">Удаление недоступно</h3>
              <ul className="grid gap-1.5 text-ink">
                {pv.blockers.map((b) => (
                  <li key={b.code} className="flex gap-2">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                    <span className="min-w-0">
                      {b.message}.
                      {FACTORY_AGENTS_ENABLED && b.code.startsWith("agent_") && (
                        <>
                          {" "}
                          <Link to={`/factory/agents/${orgId}`} className="font-medium text-accent-text underline-offset-2 hover:underline">Открыть агента</Link>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h3 className="mb-2 font-semibold text-ink">Будет удалено</h3>
              <Counts rows={COUNTS} data={pv.counts} />
            </section>
            <section>
              <h3 className="mb-2 font-semibold text-ink">Останется</h3>
              <Counts rows={KEPT} data={pv.kept} />
            </section>
          </div>

          {!blocked && pv.warnings.length > 0 && (
            <section className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3" data-testid="odel-warnings">
              <h3 className="mb-2 font-semibold text-ink">Обратите внимание</h3>
              <ul className="grid gap-1.5 text-ink">
                {pv.warnings.map((w) => (
                  <li key={w.code} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <span className="min-w-0">{w.message}.</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!blocked && (
            <div className="grid gap-4">
              <Field label="Причина (обязательно)" hint="От 3 до 500 символов. Пишется в журнал действий администраторов.">
                <textarea
                  aria-label="Причина (обязательно)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  maxLength={REASON_MAX}
                  aria-invalid={touched && !reasonOk}
                  placeholder="Например: тестовая заявка"
                  className={`w-full resize-y rounded-xl border bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent/20 ${touched && !reasonOk ? "border-danger" : "border-line-strong focus:border-accent"}`}
                />
              </Field>
              {touched && !reasonOk && <p className="-mt-3 text-xs text-danger">{ERR.reason_required}</p>}
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Field label={confirmLabel} hint={byInn ? undefined : pv.confirm.value}>
                  <input aria-label={confirmLabel} autoComplete="off" spellCheck={false} inputMode={byInn ? "numeric" : undefined}
                    className={border(!confirmOk)} value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={touched && !confirmOk} />
                </Field>
                <Field label="Код 2FA" hint="6 цифр из приложения-аутентификатора">
                  <input aria-label="Код 2FA" className={`${border(!totpOk).replace("w-full", "w-40")} text-center font-mono tracking-[0.3em]`} inputMode="numeric"
                    autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))} />
                </Field>
              </div>
              {touched && !confirmOk && <p className="-mt-3 text-xs text-danger">{mismatch}</p>}
              {touched && confirmOk && !totpOk && !error && <p className="-mt-3 text-xs text-danger">{ERR.totp_required}</p>}
            </div>
          )}
          {error && <ErrorBox error={error} />}
        </div>
      )}
    </Modal>
  );
}
