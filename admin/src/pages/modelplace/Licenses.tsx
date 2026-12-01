import { useState } from "react";
import { Pencil } from "lucide-react";
import { ApiError, api } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { canEditLicenses } from "../../roles";
import type { MpLicense } from "../../types";
import { fmtDateTime } from "../../format";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner } from "../../components/ui";
import { inputCls } from "../../components/ui";
import { ModelplaceTabs, textareaCls } from "./common";

const LANGS = [
  ["ru", "русский"],
  ["en", "английский"],
  ["zh", "китайский"],
] as const;

type Texts = Pick<MpLicense, "title_ru" | "title_en" | "title_zh" | "body_ru" | "body_en" | "body_zh">;

function LicenseForm({ lic, onClose, onSaved }: { lic: MpLicense; onClose: () => void; onSaved: (m: string) => void }) {
  const [d, setD] = useState<Texts>({ title_ru: lic.title_ru, title_en: lic.title_en, title_zh: lic.title_zh, body_ru: lic.body_ru, body_en: lic.body_en, body_zh: lic.body_zh });
  const [why, setWhy] = useState("");
  const [isDraft, setIsDraft] = useState(lic.is_draft ?? true);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems: string[] = [];
  if (LANGS.some(([l]) => !d[`title_${l}`].trim() || !d[`body_${l}`].trim())) problems.push("Заполните название и текст на трёх языках");
  if (!why.trim()) problems.push("Укажите основание изменения — оно пишется в журнал");

  const save = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      const body = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()]));
      await api(`/admin/modelplace/licenses/${encodeURIComponent(lic.code)}`, { method: "PUT", body: { ...body, is_draft: isDraft, reason: why.trim() } });
      onSaved(`Лицензия «${d.title_ru.trim()}» сохранена — новая версия${isDraft ? " (проект)" : ", утверждена"}`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={`Лицензия «${lic.title_ru}» · версия ${lic.version}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={save}>{busy ? "Сохранение…" : "Сохранить новую версию"}</Button>
        </>
      }
    >
      <p className={`mb-4 rounded-xl px-3 py-2 text-sm ${isDraft ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}>
        {isDraft ? "Покупатель увидит пометку «Проект условий, до утверждения юристом»." : "Пометка «проект» с карточки модели исчезнет."} Сохранение создаёт версию {lic.version + 1}; уже отправленные запросы ссылаются на прежнюю.
      </p>
      <label className="mb-5 flex items-start gap-2.5 text-sm text-ink">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" checked={!isDraft} onChange={(e) => setIsDraft(!e.target.checked)} />
        <span>
          Текст утверждён юристом
          <span className="block text-xs text-muted">Снимите отметку, если это снова проект условий.</span>
        </span>
      </label>
      <div className="space-y-5">
        {LANGS.map(([l, name]) => (
          <fieldset key={l} className="space-y-3">
            <legend className="mb-2 text-sm font-semibold text-ink">Текст — {name}</legend>
            <Field label="Название">
              <input className={inputCls} maxLength={120} value={d[`title_${l}`]} onChange={(e) => setD((x) => ({ ...x, [`title_${l}`]: e.target.value }))} />
            </Field>
            <Field label="Условия">
              <textarea className={textareaCls} rows={5} maxLength={10000} value={d[`body_${l}`]} onChange={(e) => setD((x) => ({ ...x, [`body_${l}`]: e.target.value }))} />
            </Field>
          </fieldset>
        ))}
        <Field label="Основание изменения (обязательно)" hint="Пишется в журнал действий администраторов.">
          <textarea className={textareaCls} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Например: правки юриста по сроку действия" />
        </Field>
      </div>
      {touched && problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-xs text-danger">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

export default function Licenses() {
  const { me } = useSession();
  const canEdit = canEditLicenses(me?.roles);
  const { data, error, loading, reload } = useApi<MpLicense[] | { items: MpLicense[] }>("/admin/modelplace/licenses");
  const items = Array.isArray(data) ? data : (data?.items ?? []);
  const [edit, setEdit] = useState<MpLicense | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Моделплейс" subtitle="Тексты лицензий, которые покупатель видит в карточке модели и в запросе на покупку" />
      <ModelplaceTabs />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && items.length === 0 && <Card><Empty>Лицензий нет</Empty></Card>}
      <div className="grid gap-5 xl:grid-cols-3">
        {items.map((l) => (
          <Card
            key={l.code}
            title={<span className="inline-flex flex-wrap items-center gap-2">{l.title_ru} <Badge>v{l.version}</Badge>{l.is_draft !== false ? <Badge tone="warning">Проект</Badge> : <Badge tone="success">Утверждена</Badge>}</span>}
            actions={canEdit && <Button size="sm" onClick={() => setEdit(l)}><Pencil className="h-3.5 w-3.5" /> Изменить</Button>}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="font-mono">{l.code}</span>
              <span>· обновлена {fmtDateTime(l.updated_at)}{l.updated_by_email ? `, ${l.updated_by_email}` : ""}</span>
            </div>
            <p className="line-clamp-[8] whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{l.body_ru}</p>
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-muted">
              <div className="truncate"><span className="text-ink-2">EN:</span> {l.title_en}</div>
              <div className="truncate"><span className="text-ink-2">ZH:</span> {l.title_zh}</div>
            </div>
          </Card>
        ))}
      </div>
      {edit && <LicenseForm lic={edit} onClose={() => setEdit(null)} onSaved={(m) => { setNotice(m); reload(); }} />}
    </>
  );
}
