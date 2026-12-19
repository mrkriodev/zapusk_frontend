import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import { hasKey, t, tf, type AdminKey } from "../i18n";
import { fmtNum } from "../format";
import type { UserDeleteBasis, UserDeleteResult, UserDeletionIssue, UserDeletionPreview } from "../types";
import { selectCls } from "./selectCls";
import { Button, ErrorBox, Field, Modal, Spinner, inputCls } from "./ui";

const REASON_MIN = 3;
const REASON_MAX = 500;
const COUNT_KEYS = ["conversations", "messages", "model_versions", "projects", "files", "objects_in_projects", "project_memberships",
  "ideas", "listings", "purchase_requests", "org_memberships", "factory_applications", "notifications", "emails", "credits"] as const;
const KEPT_KEYS = ["payments", "refunds", "receipts", "offer_acceptances", "legal_acceptances", "credit_ledger", "audit_entries"] as const;

const rub = (kop: number) =>
  (kop / 100).toLocaleString("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: kop % 100 ? 2 : 0 });

const label = (prefix: string, code: string, fallback: string) => {
  const k = `${prefix}${code}`;
  return hasKey(k) ? t(k as AdminKey) : fallback;
};

function countValue(v: UserDeletionPreview["counts"][string]) {
  return typeof v === "number" ? v : v?.available ?? 0;
}

function Issue({ issue, kind, email }: { issue: UserDeletionIssue; kind: "b" | "w"; email: string }) {
  const d = issue.details ?? {};
  const refund = issue.code === "refund_required";
  const text = refund ? tf("udel.b.refund_required", { amount: rub(Number(d.amount_kopecks) || 0) }) : label(`udel.${kind}.`, issue.code, issue.message);
  const orgs = Array.isArray(d.orgs) ? (d.orgs as { name?: string }[]).map((o) => o.name).filter(Boolean).join(", ") : "";
  const count = typeof d.count === "number" && d.count > 1 ? ` (${fmtNum(d.count)})` : "";
  return (
    <li className="flex gap-2">
      {kind === "b" ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
      <span className="min-w-0">
        {text}
        {count}
        {orgs && <span className="text-ink-2">: {orgs}</span>}
        {refund && (
          <>
            {" "}
            <Link to={`${String(d.url || "/billing/refunds")}?q=${encodeURIComponent(email)}`} className="font-medium text-accent-text underline-offset-2 hover:underline">
              {t("udel.b.refund_link")}
            </Link>
          </>
        )}
      </span>
    </li>
  );
}

/** Удаление пользователя (только superadmin): превью, блокеры, основание, причина, e-mail, 2FA. */
export default function DeleteUserModal({ userId, onClose, onDeleted }: { userId: string; onClose: () => void; onDeleted: (r: UserDeleteResult, email: string) => void }) {
  const path = `/admin/users/${encodeURIComponent(userId)}`;
  const { data: pv, error: pvError, loading, reload } = useApi<UserDeletionPreview>(`${path}/deletion-preview`);
  const [basis, setBasis] = useState<UserDeleteBasis>("user_request");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [totp, setTotp] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blocked = !pv || !pv.can_delete || pv.blockers.length > 0;
  const reasonOk = reason.trim().length >= REASON_MIN && reason.trim().length <= REASON_MAX;
  const emailOk = !!pv && email.trim().toLowerCase() === pv.user.email.trim().toLowerCase();
  const totpOk = totp.length === 6;

  const submit = async () => {
    setTouched(true);
    if (blocked || !reasonOk || !emailOk || !totpOk || !pv) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<UserDeleteResult>(path, { method: "DELETE", body: { reason: reason.trim(), basis, confirm_email: email.trim(), totp_code: totp } });
      onDeleted(r, pv.user.email);
    } catch (e) {
      if (e instanceof ApiError && e.code === "deletion_blocked") reload();
      if (e instanceof ApiError && (e.code === "totp_invalid" || e.code === "totp_required")) setTotp("");
      const msg = e instanceof ApiError
        ? ({ email_mismatch: t("udel.err.email"), totp_invalid: t("udel.err.totp_invalid"), totp_required: t("udel.err.totp"), reason_required: t("udel.err.reason") } as Record<string, string>)[e.code] ?? e.message
        : e instanceof Error ? e.message : String(e);
      setError(msg);
      setBusy(false);
    }
  };

  const fieldCls = (bad: boolean, w = "w-full") => inputCls.replace("border-line-strong", touched && bad ? "border-danger" : "border-line-strong").replace("w-full", w);

  return (
    <Modal
      wide
      title={pv ? tf("udel.title", { email: pv.user.email }) : t("udel.button")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("udel.cancel")}</Button>
          <Button variant="danger" onClick={submit} disabled={busy || blocked} data-testid="udel-confirm">
            {busy ? t("udel.busy") : t("udel.confirm")}
          </Button>
        </>
      }
    >
      {!pv && loading && <Spinner label={t("udel.loading")} />}
      {pvError && !pv && <ErrorBox error={pvError} onRetry={reload} />}
      {pv && (
        <div className="grid gap-4 text-sm">
          <p className="text-ink-2">{t("udel.intro")}</p>

          {pv.blockers.length > 0 && (
            <section className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-3" data-testid="udel-blockers">
              <h3 className="mb-2 font-semibold text-danger">{t("udel.blockers")}</h3>
              <ul className="grid gap-1.5 text-ink">{pv.blockers.map((b) => <Issue key={b.code} issue={b} kind="b" email={pv.user.email} />)}</ul>
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h3 className="mb-2 font-semibold text-ink">{t("udel.removed")}</h3>
              <dl className="grid gap-1">
                {COUNT_KEYS.filter((k) => countValue(pv.counts[k]) > 0).map((k) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="min-w-0 text-ink-2">{t(`udel.c.${k}` as AdminKey)}</dt>
                    <dd className="tabular font-medium text-ink">{fmtNum(countValue(pv.counts[k]))}</dd>
                  </div>
                ))}
                {COUNT_KEYS.every((k) => !countValue(pv.counts[k])) && <div className="text-muted">—</div>}
              </dl>
            </section>
            <section>
              <h3 className="mb-2 font-semibold text-ink">{t("udel.kept")}</h3>
              <dl className="grid gap-1">
                {KEPT_KEYS.filter((k) => Number(pv.kept[k]) > 0).map((k) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="min-w-0 text-ink-2">{t(`udel.k.${k}` as AdminKey)}</dt>
                    <dd className="tabular font-medium text-ink">{fmtNum(Number(pv.kept[k]))}</dd>
                  </div>
                ))}
                {KEPT_KEYS.every((k) => !Number(pv.kept[k])) && <div className="text-muted">—</div>}
              </dl>
            </section>
          </div>

          {pv.warnings.length > 0 && (
            <section className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3" data-testid="udel-warnings">
              <h3 className="mb-2 font-semibold text-ink">{t("udel.warnings")}</h3>
              <ul className="grid gap-1.5 text-ink">{pv.warnings.map((w) => <Issue key={w.code} issue={w} kind="w" email={pv.user.email} />)}</ul>
            </section>
          )}

          {!blocked && (
            <div className="grid gap-4">
              <Field label={t("udel.basis")}>
                <select aria-label={t("udel.basis")} className={`${selectCls} w-full`} value={basis} onChange={(e) => setBasis(e.target.value as UserDeleteBasis)}>
                  <option value="user_request">{t("udel.basis.user_request")}</option>
                  <option value="rules_violation">{t("udel.basis.rules_violation")}</option>
                </select>
              </Field>
              {basis === "rules_violation" && (
                <div role="note" className="flex gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-ink" data-testid="udel-basis-warn">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <span>{t("udel.basis.warn")}</span>
                </div>
              )}
              <Field label={t("udel.reason")} hint={t("udel.reason.hint")}>
                <textarea
                  aria-label={t("udel.reason")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  maxLength={REASON_MAX}
                  aria-invalid={touched && !reasonOk}
                  placeholder={t("udel.reason.placeholder")}
                  className={`w-full resize-y rounded-xl border bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent/20 ${touched && !reasonOk ? "border-danger" : "border-line-strong focus:border-accent"}`}
                />
              </Field>
              {touched && !reasonOk && <p className="-mt-3 text-xs text-danger">{t("udel.err.reason")}</p>}
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Field label={t("udel.email")}>
                  <input aria-label={t("udel.email")} type="email" autoComplete="off" spellCheck={false} placeholder={t("udel.email.placeholder")}
                    className={fieldCls(!emailOk)} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={touched && !emailOk} />
                </Field>
                <Field label={t("udel.totp")} hint={t("udel.totp.hint")}>
                  <input aria-label={t("udel.totp")} className={`${fieldCls(!totpOk, "w-40")} text-center font-mono tracking-[0.3em]`} inputMode="numeric"
                    autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))} />
                </Field>
              </div>
              {touched && !emailOk && <p className="-mt-3 text-xs text-danger">{t("udel.err.email")}</p>}
              {touched && emailOk && !totpOk && <p className="-mt-3 text-xs text-danger">{t("udel.err.totp")}</p>}
            </div>
          )}
          {error && <ErrorBox error={error} />}
        </div>
      )}
    </Modal>
  );
}
