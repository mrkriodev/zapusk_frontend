import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import type { ModerationReason, ReasonList } from "../types";
import { KIND_LABEL } from "../moderation";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, Table, inputCls, td } from "../components/ui";
import Crumbs from "../components/Crumbs";
import { t as tr } from "../i18n";

const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";

type Draft = Omit<ModerationReason, "sort"> & { sort: string };

const EMPTY: Draft = { code: "", kind: "changes", text_ru: "", text_en: "", text_zh: "", rule_ref: "", active: true, sort: "100" };

function ReasonForm({ initial, isNew, onClose, onSaved }: { initial: Draft; isNew: boolean; onClose: () => void; onSaved: (msg: string) => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const up = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const problems: string[] = [];
  if (isNew && !/^[a-z][a-z0-9_]{2,48}$/.test(d.code)) problems.push("Код — латиница в нижнем регистре, цифры и «_», от 3 символов");
  if (!d.text_ru.trim() || !d.text_en.trim() || !d.text_zh.trim()) problems.push("Заполните текст для автора на трёх языках");
  if (!why.trim()) problems.push("Укажите основание изменения — оно пишется в журнал");

  const save = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    const body = {
      kind: d.kind,
      text_ru: d.text_ru.trim(),
      text_en: d.text_en.trim(),
      text_zh: d.text_zh.trim(),
      rule_ref: d.rule_ref?.trim() || null,
      active: d.active,
      sort: Number(d.sort) || 0,
      reason: why.trim(),
    };
    try {
      if (isNew) await api("/admin/moderation/reasons", { method: "POST", body: { code: d.code, ...body } });
      else await api(`/admin/moderation/reasons/${encodeURIComponent(d.code)}`, { method: "PUT", body });
      onSaved(isNew ? `Причина ${d.code} добавлена` : `Причина ${d.code} сохранена`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "Причина с таким кодом уже есть" : e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={isNew ? "Новая причина" : `Причина ${d.code}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={save}>
            {busy ? "Сохранение…" : "Сохранить"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_180px_110px]">
        <Field label="Код">
          <input className={`${inputCls} font-mono`} value={d.code} disabled={!isNew} maxLength={48} onChange={(e) => up("code", e.target.value.trim())} placeholder="incomplete_card" />
        </Field>
        <Field label="Для решения">
          <select className={`${selectCls} w-full`} value={d.kind} onChange={(e) => up("kind", e.target.value as Draft["kind"])}>
            <option value="changes">На доработку</option>
            <option value="reject">Отклонение</option>
            <option value="both">Оба решения</option>
            <option value="unpublish">Снятие с публикации</option>
          </select>
        </Field>
        <Field label="Порядок">
          <input className={inputCls} inputMode="numeric" value={d.sort} onChange={(e) => up("sort", e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
      </div>
      <div className="mt-4 space-y-4">
        <Field label="Текст для автора — русский">
          <textarea className={textareaCls} rows={2} maxLength={500} value={d.text_ru} onChange={(e) => up("text_ru", e.target.value)} />
        </Field>
        <Field label="Текст для автора — английский">
          <textarea className={textareaCls} rows={2} maxLength={500} value={d.text_en} onChange={(e) => up("text_en", e.target.value)} />
        </Field>
        <Field label="Текст для автора — китайский">
          <textarea className={textareaCls} rows={2} maxLength={500} value={d.text_zh} onChange={(e) => up("text_zh", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Пункт правил платформы">
            <input className={inputCls} value={d.rule_ref ?? ""} maxLength={80} onChange={(e) => up("rule_ref", e.target.value)} placeholder="Например: 12.6 п. 3" />
          </Field>
          <label className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong">
            <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={d.active} onChange={(e) => up("active", e.target.checked)} />
            Действует
          </label>
        </div>
        <Field label="Основание изменения (обязательно)" hint="Пишется в журнал действий администраторов. Удаления нет — ненужную причину выключите.">
          <textarea className={textareaCls} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Например: уточнили формулировку по обращению автора" />
        </Field>
      </div>
      {touched && problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-xs text-danger">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

export default function Reasons() {
  const { data, error, loading, reload } = useApi<ReasonList | ModerationReason[]>("/admin/moderation/reasons?kind=all");
  const items = (Array.isArray(data) ? data : (data?.items ?? [])).slice().sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
  const [edit, setEdit] = useState<{ draft: Draft; isNew: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        back={<Crumbs items={[{ label: tr("nav.modelplace"), to: "/modelplace" }, { label: tr("reasons.title") }]} />}
        title={tr("reasons.title")}
        subtitle="Справочник причин для решений «На доработку» и «Отклонить». Текст уходит автору на языке заявки."
        actions={
          <Button variant="primary" onClick={() => setEdit({ draft: EMPTY, isNew: true })}>
            <Plus className="h-4 w-4" /> Добавить причину
          </Button>
        }
      />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      <Card bodyClassName="">
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (items.length === 0 ? (
          <Empty>Справочник пуст</Empty>
        ) : (
          <Table head={["Код", "Решение", "Текст для автора", "Правило", "Статус", ""]} minWidth={980}>
            {items.map((r) => (
              <tr key={r.code} className={`hover:bg-panel ${r.active ? "" : "opacity-60"}`}>
                <td className={`${td} whitespace-nowrap font-mono text-xs`}>{r.code}</td>
                <td className={td}><Badge tone={r.kind === "reject" ? "danger" : r.kind === "changes" ? "warning" : "neutral"}>{KIND_LABEL[r.kind]}</Badge></td>
                <td className={`${td} max-w-[460px]`}>
                  <div>{r.text_ru}</div>
                  <div className="mt-0.5 text-xs text-muted">{r.text_en}</div>
                  <div className="text-xs text-muted">{r.text_zh}</div>
                </td>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{r.rule_ref || "—"}</td>
                <td className={td}>{r.active ? <Badge tone="success">Действует</Badge> : <Badge>Выключена</Badge>}</td>
                <td className={`${td} text-right`}>
                  <Button size="sm" variant="ghost" aria-label={`Изменить ${r.code}`} onClick={() => setEdit({ draft: { ...r, rule_ref: r.rule_ref ?? "", sort: String(r.sort) }, isNew: false })}>
                    <Pencil className="h-3.5 w-3.5" /> Изменить
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ))}
      </Card>
      {edit && (
        <ReasonForm
          initial={edit.draft}
          isNew={edit.isNew}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setNotice(m);
            reload();
          }}
        />
      )}
    </>
  );
}
