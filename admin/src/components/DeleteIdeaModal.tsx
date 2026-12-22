import { useState } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { ApiError, api } from "../api";
import { t, tf, type AdminKey } from "../i18n";
import { fmtNum } from "../format";
import type { IdeaDeleteResult, IdeaDetail } from "../types";
import { Button, ErrorBox, Field, Modal, inputCls } from "./ui";

const REASON_MIN = 3;
const REASON_MAX = 500;

/** Удаление идеи (superadmin, support): что удалится, причина и код 2FA. */
export default function DeleteIdeaModal({ idea, onClose, onDeleted }: { idea: IdeaDetail; onClose: () => void; onDeleted: (r: IdeaDeleteResult) => void }) {
  const [reason, setReason] = useState("");
  const [totp, setTotp] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const no2fa = idea.actor_totp_enabled === false;
  const reasonOk = reason.trim().length >= REASON_MIN && reason.trim().length <= REASON_MAX;
  const totpOk = totp.length === 6;
  const triageRuns = (idea.triage ? 1 : 0) + (idea.triage_history?.length ?? 0);
  const rows: [AdminKey, number | null][] = [
    ["idel.c.idea", null],
    ["idel.c.replies", idea.replies.length],
    ["idel.c.notes", idea.notes.length],
    ["idel.c.history", idea.history.length],
    ["idel.c.triage", triageRuns],
    ["idel.c.attachment", idea.attachment ? 1 : 0],
    ["idel.c.notifications", null],
  ];

  const submit = async () => {
    setTouched(true);
    if (no2fa || !reasonOk || !totpOk) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<IdeaDeleteResult>(`/admin/ideas/${encodeURIComponent(idea.id)}`, { method: "DELETE", body: { reason: reason.trim(), totp_code: totp } });
      onDeleted(r);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "totp_invalid" || e.code === "totp_required")) setTotp("");
      const msg = e instanceof ApiError
        ? ({ totp_invalid: t("udel.err.totp_invalid"), totp_required: t("udel.err.totp"), reason_required: t("udel.err.reason"), triage_running: t("idel.err.triage") } as Record<string, string>)[e.code] ?? e.message
        : e instanceof Error ? e.message : String(e);
      setError(msg);
      setBusy(false);
    }
  };

  const fieldCls = (bad: boolean, w = "w-full") => inputCls.replace("border-line-strong", touched && bad ? "border-danger" : "border-line-strong").replace("w-full", w);

  return (
    <Modal
      title={tf("idel.title", { n: idea.number })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("udel.cancel")}</Button>
          <Button variant="danger" onClick={submit} disabled={busy || no2fa} data-testid="idel-confirm">
            {busy ? t("udel.busy") : t("udel.confirm")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <p className="break-words font-medium text-ink">«{idea.title}»</p>
        <p className="text-ink-2">{t("idel.intro")}</p>

        <section>
          <h3 className="mb-2 font-semibold text-ink">{t("idel.removed")}</h3>
          <dl className="grid gap-1">
            {rows.filter(([, n]) => n === null || n > 0).map(([k, n]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="min-w-0 text-ink-2">{t(k)}</dt>
                <dd className="tabular font-medium text-ink">{n === null ? "" : fmtNum(n)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {idea.merged.length > 0 && (
          <div role="note" className="flex gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-ink" data-testid="idel-merged">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>{tf("idel.merged", { n: idea.merged.length })}</span>
          </div>
        )}

        {no2fa ? (
          <div role="alert" className="flex gap-2 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-ink" data-testid="idel-no2fa">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <span>{t("idel.no2fa")}</span>
          </div>
        ) : (
          <div className="grid gap-4">
            <Field label={t("udel.reason")} hint={t("udel.reason.hint")}>
              <textarea
                aria-label={t("udel.reason")}
                value={reason}
                onChange={(e) => { setReason(e.target.value); setError(null); }}
                rows={3}
                maxLength={REASON_MAX}
                aria-invalid={touched && !reasonOk}
                className={`w-full resize-y rounded-xl border bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent/20 ${touched && !reasonOk ? "border-danger" : "border-line-strong focus:border-accent"}`}
              />
            </Field>
            {touched && !reasonOk && <p className="-mt-3 text-xs text-danger">{t("udel.err.reason")}</p>}
            <Field label={t("udel.totp")} hint={t("udel.totp.hint")}>
              <input aria-label={t("udel.totp")} className={`${fieldCls(!totpOk, "w-40")} text-center font-mono tracking-[0.3em]`} inputMode="numeric"
                autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => { setTotp(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(null); }} />
            </Field>
            {touched && reasonOk && !totpOk && <p className="-mt-3 text-xs text-danger">{t("udel.err.totp")}</p>}
          </div>
        )}
        {error && <ErrorBox error={error} />}
      </div>
    </Modal>
  );
}
