import { useMemo, useState } from "react";
import { Lock, Pencil, Plus } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import type { ListingLang, ModerationTerm, TermDictionary, TermList } from "../types";
import { AUTOCHECK_LEVEL, DICTIONARIES, LANG_LABEL, dictionaryLabel } from "../moderation";
import { fmtDateTime } from "../format";
import SearchInput from "../components/SearchInput";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, Table, inputCls, td } from "../components/ui";
import Crumbs from "../components/Crumbs";
import { canAccess } from "../roles";
import { t as tr } from "../i18n";

const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";

const ERRORS: Record<string, string> = {
  term_exists: "Такой термин уже есть в этом словаре",
  invalid_term: "Термин — от 2 до 80 символов",
  invalid_dictionary: "Неизвестный словарь",
  invalid_lang: "Язык термина: ru, en или zh",
  reason_required: "Укажите основание изменения",
  term_not_found: "Термин не найден — обновите страницу",
};

type Draft = { id?: string | number; dictionary: TermDictionary; term: string; lang: ListingLang; active: boolean };

function TermForm({ initial, onClose, onSaved }: { initial: Draft; onClose: () => void; onSaved: (msg: string) => void }) {
  const isNew = !initial.id;
  const [d, setD] = useState<Draft>(initial);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const up = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const term = d.term.trim().replace(/\s+/g, " ");
  const problems: string[] = [];
  if (term.length < 2 || term.length > 80) problems.push("Термин — от 2 до 80 символов");
  if (!why.trim()) problems.push("Укажите основание изменения — оно пишется в журнал");

  const save = async () => {
    setTouched(true);
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      if (isNew) await api("/admin/moderation/terms", { method: "POST", body: { dictionary: d.dictionary, term, lang: d.lang, reason: why.trim() } });
      else await api(`/admin/moderation/terms/${encodeURIComponent(String(d.id))}`, { method: "PUT", body: { term, active: d.active, reason: why.trim() } });
      onSaved(isNew ? `Термин «${term}» добавлен в словарь «${dictionaryLabel(d.dictionary)}»` : `Термин «${term}» сохранён`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError && e.code && ERRORS[e.code] ? ERRORS[e.code] : e instanceof ApiError && e.status === 409 ? ERRORS.term_exists : e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={isNew ? "Новый термин" : `Термин «${initial.term}»`}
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
      <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
        <Field label="Словарь">
          <select className={`${selectCls} w-full`} value={d.dictionary} disabled={!isNew} onChange={(e) => up("dictionary", e.target.value as TermDictionary)}>
            {DICTIONARIES.map((x) => (
              <option key={x.id} value={x.id}>{x.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Язык">
          <select className={`${selectCls} w-full`} value={d.lang} disabled={!isNew} onChange={(e) => up("lang", e.target.value as ListingLang)}>
            {(["ru", "en", "zh"] as const).map((l) => (
              <option key={l} value={l}>{LANG_LABEL[l]}</option>
            ))}
          </select>
        </Field>
      </div>
      <p className="mt-2 text-xs text-muted">{DICTIONARIES.find((x) => x.id === d.dictionary)?.hint}</p>
      <div className="mt-4 space-y-4">
        <Field
          label="Термин"
          hint="Сохраняется в нижнем регистре, ё заменяется на е. Ищется по границам слов. Русские термины совпадают по основе: «боеприпас» найдёт и «боеприпасы»."
        >
          <input className={inputCls} value={d.term} maxLength={80} onChange={(e) => up("term", e.target.value)} placeholder="Например: камера сгорания" />
        </Field>
        {!isNew && (
          <label className="flex h-10 w-fit cursor-pointer select-none items-center gap-2 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong">
            <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={d.active} onChange={(e) => up("active", e.target.checked)} />
            Действует
          </label>
        )}
        <Field label="Основание изменения (обязательно)" hint="Пишется в журнал действий администраторов. Удаления нет — ненужный термин выключите.">
          <textarea className={textareaCls} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Например: ложные срабатывания на «сопло» в заявках по 3D-печати" />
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Сервер отдаёт создателя строкой (почта или id пользователя) или объектом; null — стартовый набор миграции. */
const who = (c: ModerationTerm["created_by"]) =>
  !c ? "миграция" : typeof c === "string" ? (UUID.test(c) ? `администратор ${c.slice(0, 8)}` : c) : c.name || c.email;

export default function Terms() {
  const { me } = useSession();
  const canEdit = !!me?.roles.includes("superadmin");
  const { data, error, loading, reload } = useApi<TermList>("/admin/moderation/terms");
  const all = useMemo(() => (Array.isArray(data) ? data : (data?.items ?? [])), [data]);
  const [dict, setDict] = useState<TermDictionary | "">("");
  const [lang, setLang] = useState<ListingLang | "">("");
  const [q, setQ] = useState("");
  const [inactive, setInactive] = useState(true);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of all) if (t.active) c[t.dictionary] = (c[t.dictionary] ?? 0) + 1;
    return c;
  }, [all]);
  const needle = q.trim().toLowerCase().replace(/ё/g, "е");
  const items = all
    .filter((t) => (!dict || t.dictionary === dict) && (!lang || t.lang === lang) && (inactive || t.active))
    .filter((t) => !needle || t.term.toLowerCase().replace(/ё/g, "е").includes(needle))
    .sort((a, b) => a.dictionary.localeCompare(b.dictionary) || a.lang.localeCompare(b.lang) || a.term.localeCompare(b.term, "ru"));
  const current = DICTIONARIES.find((x) => x.id === dict);

  return (
    <>
      <PageHeader
        back={<Crumbs items={[{ label: tr("nav.modelplace"), to: canAccess(me?.roles, "modelplace") ? "/modelplace" : undefined }, { label: tr("nav.terms") }]} />}
        title={tr("nav.terms")}
        subtitle="Термины, по которым автопроверка ищет совпадения в названии, описании и параметрах заявки. Решение всегда принимает человек."
        actions={
          canEdit ? (
            <Button variant="primary" onClick={() => setEdit({ dictionary: dict || "prohibited", term: "", lang: lang || "ru", active: true })}>
              <Plus className="h-4 w-4" /> Добавить термин
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm text-ink-2">
              <Lock className="h-3.5 w-3.5" /> Только просмотр: словари меняет суперадминистратор
            </span>
          )
        }
      />
      {notice && <div role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">{notice}</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {DICTIONARIES.map((x) => {
          const [lvl, tone] = AUTOCHECK_LEVEL[x.level];
          const active = dict === x.id;
          return (
            <button
              key={x.id}
              type="button"
              aria-pressed={active}
              onClick={() => setDict(active ? "" : x.id)}
              className={`min-w-0 rounded-2xl border bg-card px-4 py-3 text-left transition-colors ${active ? "border-accent ring-2 ring-accent/20" : "border-line hover:bg-panel"}`}
            >
              <div className="text-sm font-medium leading-snug text-ink">{x.label}</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="tabular text-2xl font-semibold text-ink">{data ? counts[x.id] ?? 0 : "…"}</span>
                <Badge tone={tone}>{lvl}</Badge>
              </div>
              <div className="mt-0.5 line-clamp-2 text-xs text-muted">{x.hint}</div>
            </button>
          );
        })}
      </div>

      <Card bodyClassName="">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Поиск термина" className="w-full sm:w-64" />
          <select aria-label="Словарь" className={selectCls} value={dict} onChange={(e) => setDict(e.target.value as TermDictionary | "")}>
            <option value="">Все словари</option>
            {DICTIONARIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
          <select aria-label="Язык" className={selectCls} value={lang} onChange={(e) => setLang(e.target.value as ListingLang | "")}>
            <option value="">Все языки</option>
            {(["ru", "en", "zh"] as const).map((l) => <option key={l} value={l}>{LANG_LABEL[l]}</option>)}
          </select>
          <label className="flex h-9 cursor-pointer select-none items-center gap-2 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong">
            <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={inactive} onChange={(e) => setInactive(e.target.checked)} />
            Показывать выключенные
          </label>
          <span className="ml-auto text-xs text-muted">{data ? `${items.length} из ${all.length}` : ""}</span>
        </div>
        {current && <p className="border-b border-line px-4 py-2.5 text-xs text-ink-2">{current.label}: {current.hint}</p>}
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (items.length === 0 ? (
          <Empty>{all.length ? "Терминов не найдено" : "Словари пусты"}</Empty>
        ) : (
          <Table head={["Термин", "Словарь", "Язык", "Статус", "Добавил", "Дата", ""]} minWidth={860}>
            {items.map((t) => (
              <tr key={t.id} className={`hover:bg-panel ${t.active ? "" : "opacity-60"}`}>
                <td className={`${td} max-w-[280px] break-words font-medium`}>{t.term}</td>
                <td className={td}><Badge tone={AUTOCHECK_LEVEL[DICTIONARIES.find((x) => x.id === t.dictionary)?.level ?? "doubt"][1]}>{dictionaryLabel(t.dictionary)}</Badge></td>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{LANG_LABEL[t.lang] ?? t.lang}</td>
                <td className={td}>{t.active ? <Badge tone="success">Действует</Badge> : <Badge>Выключен</Badge>}</td>
                <td className={`${td} max-w-[200px] truncate text-ink-2`} title={typeof t.created_by === "string" ? t.created_by : undefined}>{who(t.created_by)}</td>
                <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(t.created_at)}</td>
                <td className={`${td} text-right`}>
                  {canEdit && (
                    <Button size="sm" variant="ghost" aria-label={`Изменить термин ${t.term}`} onClick={() => setEdit({ id: t.id, dictionary: t.dictionary, term: t.term, lang: t.lang, active: t.active })}>
                      <Pencil className="h-3.5 w-3.5" /> Изменить
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ))}
      </Card>
      {edit && (
        <TermForm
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
