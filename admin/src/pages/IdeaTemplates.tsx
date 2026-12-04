import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import type { IdeaStatus, IdeaTemplate } from "../types";
import { IDEA_STATUS, isOwner } from "../ideas";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, Table, inputCls, td } from "../components/ui";
import Crumbs from "../components/Crumbs";
import { canAccess } from "../roles";
import { t as tr } from "../i18n";

const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";

type Kind = IdeaStatus | "reply";
const KINDS: [Kind, string][] = [
  ["in_review", "На рассмотрении"],
  ["planned", "Принята в план"],
  ["done", "Реализована"],
  ["rejected", "Отклонена"],
  ["merged", "Дубль"],
];
const kindLabel = (k: IdeaTemplate["status"]) => KINDS.find(([v]) => v === k)?.[1] ?? "Любой";
const kindTone = (k: IdeaTemplate["status"]) =>
  k === "rejected" ? "danger" : k === "done" ? "success" : k === "planned" ? "accent" : k === "in_review" ? "warning" : "neutral";

type Draft = Omit<IdeaTemplate, "id" | "sort"> & { id?: IdeaTemplate["id"]; sort: string };
const EMPTY: Draft = { code: "", title_ru: "", status: "in_review", text_ru: "", text_en: "", text_zh: "", active: true, sort: "100" };

function TemplateForm({ initial, onClose, onSaved }: { initial: Draft; onClose: () => void; onSaved: (msg: string) => void }) {
  const isNew = initial.id === undefined;
  const [d, setD] = useState<Draft>(initial);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const up = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const problems: string[] = [];
  if (isNew && !/^[a-z][a-z0-9_]{2,48}$/.test(d.code)) problems.push("Код — латиница в нижнем регистре, цифры и «_», от 3 символов");
  if (!d.title_ru.trim()) problems.push("Укажите название шаблона");
  if (!d.text_ru.trim() || !d.text_en.trim() || !d.text_zh.trim()) problems.push("Заполните текст на трёх языках");
  if (!why.trim()) problems.push("Укажите основание изменения — оно пишется в журнал");

  const save = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    const body = {
      title_ru: d.title_ru.trim(),
      status: d.status || null,
      text_ru: d.text_ru.trim(),
      text_en: d.text_en.trim(),
      text_zh: d.text_zh.trim(),
      active: d.active,
      sort: Number(d.sort) || 0,
      reason: why.trim(),
    };
    try {
      if (isNew) await api("/admin/ideas/templates", { method: "POST", body: { code: d.code, ...body } });
      else await api(`/admin/ideas/templates/${encodeURIComponent(String(d.id))}`, { method: "PUT", body });
      onSaved(isNew ? `Шаблон «${body.title_ru}» добавлен` : `Шаблон «${body.title_ru}» сохранён`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "Шаблон с таким кодом уже есть" : e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={isNew ? "Новый шаблон ответа" : `Шаблон «${initial.title_ru || initial.code}»`}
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
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_110px]">
        <Field label="Код">
          <input className={`${inputCls} font-mono`} value={d.code} disabled={!isNew} maxLength={48} onChange={(e) => up("code", e.target.value.trim())} placeholder="rejected_off_profile" />
        </Field>
        <Field label="Для статуса">
          <select className={`${selectCls} w-full`} value={d.status ?? ""} onChange={(e) => up("status", (e.target.value || null) as Kind | null)}>
            <option value="">Любой ответ</option>
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Порядок">
          <input className={inputCls} inputMode="numeric" value={d.sort} onChange={(e) => up("sort", e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
      </div>
      <div className="mt-4 space-y-4">
        <Field label="Название">
          <input className={inputCls} value={d.title_ru} maxLength={120} onChange={(e) => up("title_ru", e.target.value)} placeholder="Отклонена — не профиль платформы" />
        </Field>
        <Field label="Текст — русский">
          <textarea className={textareaCls} rows={3} maxLength={3000} value={d.text_ru} onChange={(e) => up("text_ru", e.target.value)} />
        </Field>
        <Field label="Текст — английский">
          <textarea className={textareaCls} rows={3} maxLength={3000} value={d.text_en} onChange={(e) => up("text_en", e.target.value)} />
        </Field>
        <Field label="Текст — китайский">
          <textarea className={textareaCls} rows={3} maxLength={3000} value={d.text_zh} onChange={(e) => up("text_zh", e.target.value)} />
        </Field>
        <label className="inline-flex h-10 cursor-pointer select-none items-center gap-2 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={d.active} onChange={(e) => up("active", e.target.checked)} />
          Действует
        </label>
        <Field label="Основание изменения (обязательно)" hint="Пишется в журнал действий администраторов. Удаления нет — ненужный шаблон выключите.">
          <textarea className={textareaCls} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Например: уточнили формулировку" />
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

export default function IdeaTemplates() {
  const { me } = useSession();
  const editable = isOwner(me?.roles);
  const { data, error, loading, reload } = useApi<IdeaTemplate[] | { items: IdeaTemplate[] }>("/admin/ideas/templates");
  const items = (Array.isArray(data) ? data : (data?.items ?? [])).slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.code.localeCompare(b.code));
  const [edit, setEdit] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        back={<Crumbs items={[{ label: tr("nav.ideas"), to: canAccess(me?.roles, "ideas") ? "/ideas" : undefined }, { label: tr("nav.idea_templates") }]} />}
        title={tr("nav.idea_templates")}
        subtitle={
          <>
            Заготовки ответов авторам идей на русском, английском и китайском. В тексте можно использовать {"{number}"} и {"{title}"}; этап, ссылку и номер основной идеи уведомление добавит само.
            {!editable && " Изменять шаблоны может только суперадминистратор."}
          </>
        }
        actions={
          editable && (
            <Button variant="primary" onClick={() => setEdit(EMPTY)}>
              <Plus className="h-4 w-4" /> Добавить шаблон
            </Button>
          )
        }
      />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}
      <Card bodyClassName="">
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data &&
          (items.length === 0 ? (
            <Empty>Шаблонов пока нет</Empty>
          ) : (
            <div className="idea-template-table"><Table head={["Шаблон", "Статус", "Текст", "Состояние", ""]} minWidth={980}>
              {items.map((t) => (
                <tr key={t.id} className={`hover:bg-panel ${t.active ? "" : "opacity-60"}`}>
                  <td className={`${td} max-w-[240px]`}>
                    <div className="font-medium text-ink">{t.title_ru || t.code}</div>
                    <div className="mt-0.5 break-all font-mono text-xs text-muted">{t.code}</div>
                  </td>
                  <td className={td}>
                    <Badge tone={kindTone(t.status)}>{t.status && t.status in IDEA_STATUS && t.status !== "merged" ? IDEA_STATUS[t.status as IdeaStatus][0] : kindLabel(t.status)}</Badge>
                  </td>
                  <td className={`${td} max-w-[480px]`}>
                    <div className="whitespace-pre-wrap break-words">{t.text_ru}</div>
                    <div className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{t.text_en}</div>
                    <div className="whitespace-pre-wrap break-words text-xs text-muted">{t.text_zh}</div>
                  </td>
                  <td className={td}>{t.active ? <Badge tone="success">Действует</Badge> : <Badge>Выключен</Badge>}</td>
                  <td className={`${td} text-right`}>
                    {editable && (
                      <Button size="sm" variant="ghost" aria-label={`Изменить ${t.title_ru || t.code}`} onClick={() => setEdit({ ...t, sort: String(t.sort ?? 0) })}>
                        <Pencil className="h-3.5 w-3.5" /> Изменить
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table></div>
          ))}
      </Card>
      {edit && (
        <TemplateForm
          initial={edit}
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
