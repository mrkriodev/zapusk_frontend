import { useEffect, useRef, useState, type ClipboardEvent as ReactClipboardEvent, type DragEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, Archive, FileText, ImagePlus, Rocket, Save, Send, TextCursorInput, Trash2 } from "lucide-react";
import { ApiError, api } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import {
  AREAS, apiForm, AUDIENCE, BODY_TEMPLATE, ENV, FIELD, KIND, LIMITS, MEDIA_ROLE, MEDIA_TYPES, canCreate, canPublish, mediaPath, mediaProblem, parseLink, parseTasks, rights, splitList,
  type MediaRole, type UpdateAudience, type UpdateDetail, type UpdateEnv, type UpdateKind, type UpdateMedia,
} from "../../updates";
import Crumbs from "../../components/Crumbs";
import { selectCls } from "../../components/selectCls";
import { Button, Card, ErrorBox, Field, Forbidden, Spinner, inputCls } from "../../components/ui";
import Markdown from "./Markdown";
import { BlobImg } from "./common";

type Item = { key: string; id?: string; file?: File; local?: string; caption: string; role: MediaRole; orig?: UpdateMedia };
type Form = {
  title: string; summary: string; body: string; kind: UpdateKind; areas: string[]; audience: UpdateAudience; environment: UpdateEnv;
  version: string; tasks: string; tz_refs: string; links: string; released_at: string;
};

const EMPTY: Form = { title: "", summary: "", body: BODY_TEMPLATE, kind: "improve", areas: [], audience: "users", environment: "prod", version: "", tasks: "", tz_refs: "", links: "", released_at: "" };
const textareaCls = "w-full rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink placeholder:text-subtle outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20";
const localInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
let seq = 0;

const UPLOAD_ERROR: Record<string, string> = {
  media_too_large: "картинка больше 5 МБ",
  invalid_media: "формат не поддерживается: можно PNG, JPEG, WEBP или GIF",
  media_limit: "в записи уже 10 картинок",
};

function Counter({ n, max }: { n: number; max: number }) {
  return <span className={`tabular ${n > max ? "text-danger" : ""}`}>{n} / {max}</span>;
}

export default function UpdateEditor() {
  const { id } = useParams();
  const { me } = useSession();
  const { data: loaded, error } = useApi<UpdateDetail>(id ? `/admin/updates/${encodeURIComponent(id)}` : null);
  if (!id) return canCreate(me) ? <EditorForm /> : <Forbidden />;
  if (error) return <ErrorBox error={error} />;
  if (!loaded) return <Spinner />;
  if (!rights(loaded, me).edit) return <Forbidden />;
  return <EditorForm key={loaded.id} initial={loaded} />;
}

function EditorForm({ initial }: { initial?: UpdateDetail }) {
  const navigate = useNavigate();
  const { me } = useSession();
  const [f, setF] = useState<Form>(() =>
    initial
      ? {
          title: initial.title, summary: initial.summary ?? "", body: initial.body ?? "", kind: initial.kind, areas: initial.areas, audience: initial.audience, environment: initial.environment,
          version: initial.version ?? "", tasks: initial.tasks.join(", "), tz_refs: initial.tz_refs.join(", "), links: initial.links.map((l) => l.url).join("\n"), released_at: localInput(initial.released_at),
        }
      : EMPTY,
  );
  const [items, setItems] = useState<Item[]>(() => [...(initial?.media ?? [])].sort((a, b) => a.sort - b.sort).map((m) => ({ key: m.id, id: m.id, caption: m.caption, role: m.role, orig: m })));
  const [removed, setRemoved] = useState<string[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  // после создания записи с ошибкой загрузки картинок редактор открывается заново по /:id/edit — текст ошибки переносим
  const location = useLocation();
  const [saveError, setSaveError] = useState<string | null>(() => (location.state as { saveError?: string } | null)?.saveError ?? null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"text" | "preview">("text");
  const [drag, setDrag] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));
  const status = initial?.status ?? "draft";
  const can = initial ? rights(initial, me) : { edit: true, submit: true, publish: canPublish(me), archive: false, delete: false };

  // Освобождаем object URL локальных картинок
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => () => itemsRef.current.forEach((it) => it.local && URL.revokeObjectURL(it.local)), []);

  const addFiles = (files: File[]) => {
    const errs: string[] = [];
    const ok: Item[] = [];
    for (const file of files) {
      const p = mediaProblem(file);
      if (p) { errs.push(p); continue; }
      if (items.length + ok.length >= LIMITS.media) { errs.push(`«${file.name}»: в записи может быть не больше ${LIMITS.media} картинок.`); continue; }
      ok.push({ key: `new-${++seq}`, file, local: URL.createObjectURL(file), caption: "", role: "screen" });
    }
    setFileErrors(errs);
    if (ok.length) setItems((xs) => [...xs, ...ok]);
  };

  // Ctrl+V с картинкой — в любом месте редактора (текст из буфера вставляется как обычно)
  const onPaste = (e: ClipboardEvent | ReactClipboardEvent) => {
    const files = [...(e.clipboardData?.files ?? [])];
    if (!files.length) return;
    e.preventDefault();
    addFiles(files.map((file, i) => (file.name && file.name !== "image.png" ? file : new File([file], `buffer-${Date.now()}-${i + 1}.${(file.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: file.type }))));
  };
  const pasteRef = useRef(onPaste);
  useEffect(() => { pasteRef.current = onPaste; });
  useEffect(() => {
    const h = (e: ClipboardEvent) => pasteRef.current(e);
    document.addEventListener("paste", h);
    return () => document.removeEventListener("paste", h);
  }, []);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    addFiles([...e.dataTransfer.files]);
  };

  const patchItem = (key: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => setItems((xs) => {
    const ys = [...xs];
    const j = i + d;
    if (j < 0 || j >= ys.length) return xs;
    [ys[i], ys[j]] = [ys[j], ys[i]];
    return ys;
  });
  const drop = (it: Item) => {
    if (it.id) setRemoved((r) => [...r, it.id!]);
    if (it.local) URL.revokeObjectURL(it.local);
    setItems((xs) => xs.filter((x) => x.key !== it.key));
  };
  const insertAtCursor = (text: string) => {
    const el = bodyRef.current;
    const pos = el ? el.selectionStart : f.body.length;
    const before = f.body.slice(0, pos);
    const sep = before && !before.endsWith("\n") ? "\n\n" : "";
    set({ body: `${before}${sep}${text}\n${f.body.slice(pos)}` });
    setTab("text");
  };
  const insertTemplate = () => {
    if (!f.body.trim()) set({ body: BODY_TEMPLATE });
    else if (!f.body.includes("## Что нового")) set({ body: `${f.body.trimEnd()}\n\n${BODY_TEMPLATE}` });
  };

  const noMediaWarning = (f.kind === "new" || f.kind === "improve") && f.audience === "users" && items.length === 0;

  function check(target: "draft" | "submit" | "publish") {
    const p: string[] = [];
    if (!f.title.trim()) p.push("Заполните заголовок.");
    if (target !== "draft") {
      if (!f.summary.trim()) p.push("Заполните краткое описание.");
      if (!f.areas.length) p.push("Выберите хотя бы один раздел.");
    }
    if (f.title.length > LIMITS.title) p.push(`Заголовок длиннее ${LIMITS.title} символов.`);
    if (f.summary.length > LIMITS.summary) p.push(`Краткое описание длиннее ${LIMITS.summary} символов.`);
    if (f.body.length > LIMITS.body) p.push(`Текст длиннее ${LIMITS.body.toLocaleString("ru-RU")} символов.`);
    const bad = splitList(f.tasks).filter((t) => !/^T?\d{2,4}$/i.test(t));
    if (bad.length) p.push(`Номера задач — в виде T142: ${bad.join(", ")}.`);
    const badLinks = f.links.split("\n").map((x) => x.trim()).filter((x) => x && !parseLink(x));
    if (badLinks.length) p.push(`Ссылки должны начинаться с https://: ${badLinks.join(", ")}.`);
    if (items.some((it) => it.caption.length > LIMITS.caption)) p.push(`Подпись картинки длиннее ${LIMITS.caption} символов.`);
    return p;
  }

  async function save(target: "draft" | "submit" | "publish") {
    const p = check(target);
    setProblems(p);
    setSaveError(null);
    if (p.length) return;
    setBusy(true);
    const payload = {
      title: f.title.trim(), summary: f.summary.trim(), body: f.body, kind: f.kind, areas: f.areas, audience: f.audience, environment: f.environment,
      version: f.version.trim() || null, tasks: parseTasks(f.tasks.replace(/\b(\d{2,4})\b/g, "T$1")), tz_refs: splitList(f.tz_refs),
      links: f.links.split("\n").map((x) => parseLink(x)).filter(Boolean), released_at: f.released_at ? new Date(f.released_at).toISOString() : null,
    };
    try {
      const rec = initial
        ? await api<UpdateDetail>(`/admin/updates/${encodeURIComponent(initial.id)}`, { method: "PATCH", body: payload })
        : await api<UpdateDetail>("/admin/updates", { method: "POST", body: payload });
      const base = `/admin/updates/${encodeURIComponent(rec.id)}`;
      const failed: string[] = [];
      for (const mid of removed) await api(`${base}/media/${encodeURIComponent(mid)}`, { method: "DELETE" }).catch(() => failed.push("не удалось удалить картинку"));
      for (const [sort, it] of items.entries()) {
        if (it.file) {
          const form = new FormData();
          form.append("file", it.file);
          form.append("caption", it.caption);
          form.append("role", it.role);
          try {
            const m = await apiForm<UpdateMedia>(`${base}/media`, form);
            if (m.sort !== sort) await api(`${base}/media/${encodeURIComponent(m.id)}`, { method: "PATCH", body: { sort } }).catch(() => {});
            if (it.local) URL.revokeObjectURL(it.local);
            patchItem(it.key, { id: m.id, file: undefined, local: undefined, orig: m });
          } catch (e) {
            const err = e as ApiError;
            failed.push(`«${it.file.name}»: ${UPLOAD_ERROR[err.code] ?? err.message}`);
          }
        } else if (it.id && it.orig && (it.orig.caption !== it.caption || it.orig.role !== it.role || it.orig.sort !== sort)) {
          await api(`${base}/media/${encodeURIComponent(it.id)}`, { method: "PATCH", body: { caption: it.caption, role: it.role, sort } }).catch(() => failed.push(`не удалось сохранить подпись «${it.caption}»`));
        }
      }
      if (failed.length) {
        const msg = `Запись сохранена, но с картинками не всё получилось: ${failed.join("; ")}.`;
        if (!initial) navigate(`/updates/${rec.id}/edit`, { replace: true, state: { saveError: msg } });
        else setSaveError(msg);
        return;
      }
      if (target === "submit" && rec.status === "draft") await api(`${base}/submit`, { method: "POST" });
      if (target === "publish") await api(`${base}/publish`, { method: "POST", body: payload.released_at ? { released_at: payload.released_at } : {} });
      navigate(`/updates/${rec.id}`, { replace: !initial });
    } catch (e) {
      const err = e as ApiError & { missing?: string[] };
      setSaveError(err.code === "update_incomplete" ? "Сервер не принял: не заполнены обязательные поля — заголовок, краткое описание и хотя бы один раздел." : err.message);
    } finally {
      setBusy(false);
    }
  }

  const archive = async () => {
    if (!initial) return;
    setBusy(true);
    try {
      await api(`/admin/updates/${encodeURIComponent(initial.id)}/archive`, { method: "POST" });
      navigate(`/updates/${initial.id}`);
    } catch (e) {
      setSaveError((e as ApiError).message);
      setBusy(false);
    }
  };

  const previewMedia = (mid: string, caption: string) => {
    const it = items.find((x) => x.id === mid);
    if (!it?.orig || !initial) return <div className="rounded-xl border border-dashed border-line-strong px-3 py-4 text-center text-xs text-muted">Картинка {caption ? `«${caption}» ` : ""}не найдена в записи</div>;
    return (
      <>
        <BlobImg path={mediaPath(initial.id, it.orig)} alt={caption} className="max-h-80 w-full rounded-xl bg-panel object-contain ring-1 ring-line" />
        {caption && <figcaption className="mt-1.5 text-[13px] text-muted">{caption}</figcaption>}
      </>
    );
  };

  const tabBtn = (v: "text" | "preview", label: string) => (
    <button type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`h-8 rounded-full px-3 text-sm font-medium xl:hidden ${tab === v ? "bg-card text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
      {label}
    </button>
  );

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }} onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)} onDrop={onDrop}>
      <Crumbs items={[{ label: "Обновления платформы", to: "/updates" }, ...(initial ? [{ label: initial.title, to: `/updates/${initial.id}` }] : []), { label: initial ? "Правка" : "Новое обновление" }]} />
      <h1 className="mb-5 break-words text-2xl font-semibold tracking-tight text-ink">{initial ? "Правка обновления" : "Новое обновление"}</h1>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <div className="space-y-4">
              <Field label="Заголовок" hint={<Counter n={f.title.length} max={LIMITS.title} />}>
                <input className={inputCls} value={f.title} maxLength={LIMITS.title + 20} onChange={(e) => set({ title: e.target.value })} placeholder="Что изменилось — коротко" />
              </Field>
              <Field label="Краткое описание" hint={<Counter n={f.summary.length} max={LIMITS.summary} />}>
                <textarea className={textareaCls} rows={3} value={f.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="Зачем это и где видно" />
              </Field>
              <div>
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-[13px] font-medium text-ink-2">Текст (Markdown, формулы $…$)</span>
                  <div role="tablist" aria-label="Текст и предпросмотр" className="inline-flex rounded-full bg-panel-2 p-1 xl:hidden">
                    {tabBtn("text", "Текст")}
                    {tabBtn("preview", "Предпросмотр")}
                  </div>
                  <Button size="sm" variant="ghost" onClick={insertTemplate}><FileText className="h-3.5 w-3.5" /> Шаблон</Button>
                </div>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  <div className={tab === "text" ? "" : "hidden xl:block"}>
                    <textarea ref={bodyRef} aria-label="Текст записи" className={`${textareaCls} min-h-[320px] font-mono text-[13px] leading-relaxed`} value={f.body} onChange={(e) => set({ body: e.target.value })} />
                    <div className="mt-1 text-right text-xs text-muted"><Counter n={f.body.length} max={LIMITS.body} /></div>
                  </div>
                  <div data-testid="editor-preview" className={`min-h-[320px] min-w-0 rounded-xl border border-line bg-panel p-4 ${tab === "preview" ? "" : "hidden xl:block"}`}>
                    <div className="mb-2 hidden text-xs font-medium uppercase tracking-wide text-muted xl:block">Предпросмотр</div>
                    <Markdown text={f.body} media={previewMedia} />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card title={`Картинки (${items.length} из ${LIMITS.media})`}>
            <div
              data-testid="media-drop"
              className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center text-sm transition-colors ${drag ? "border-accent bg-accent-soft" : "border-line-strong"}`}
            >
              <ImagePlus className="h-6 w-6 text-muted" strokeWidth={1.6} />
              <p className="text-ink-2">Перетащите картинки сюда или вставьте из буфера (Ctrl+V)</p>
              <p className="text-xs text-muted">PNG, JPEG, WEBP или GIF, до 5 МБ, не больше {LIMITS.media} на запись</p>
              <Button size="sm" onClick={() => fileRef.current?.click()}>Выбрать файлы</Button>
              <input ref={fileRef} type="file" multiple accept={MEDIA_TYPES.join(",")} aria-label="Файлы картинок" className="sr-only" onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
            </div>
            {fileErrors.length > 0 && (
              <div role="alert" data-testid="media-errors" className="mt-3 space-y-1 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
                {fileErrors.map((e) => <p key={e} className="[overflow-wrap:anywhere]">{e}</p>)}
              </div>
            )}
            {items.length > 0 && (
              <ul className="mt-3 space-y-3" aria-label="Картинки записи">
                {items.map((it, i) => (
                  <li key={it.key} data-testid="media-item" className="flex flex-col gap-3 rounded-xl border border-line p-3 sm:flex-row">
                    {it.local ? (
                      <img src={it.local} alt={it.caption} className="aspect-[16/10] w-full shrink-0 rounded-lg bg-panel object-contain ring-1 ring-line sm:w-40" />
                    ) : initial && it.orig ? (
                      <BlobImg path={mediaPath(initial.id, it.orig, true)} alt={it.caption} className="aspect-[16/10] w-full shrink-0 rounded-lg bg-panel object-contain ring-1 ring-line sm:w-40" />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-2">
                      <input aria-label={`Подпись картинки ${i + 1}`} className={inputCls} value={it.caption} onChange={(e) => patchItem(it.key, { caption: e.target.value })} placeholder="Подпись: что на картинке" />
                      <div className="flex flex-wrap items-center gap-2">
                        <select aria-label={`Роль картинки ${i + 1}`} className={selectCls} value={it.role} onChange={(e) => patchItem(it.key, { role: e.target.value as MediaRole })}>
                          {(Object.keys(MEDIA_ROLE) as MediaRole[]).map((r) => <option key={r} value={r}>{MEDIA_ROLE[r]}</option>)}
                        </select>
                        <span className="text-xs text-muted"><Counter n={it.caption.length} max={LIMITS.caption} /></span>
                        <span className="ml-auto flex items-center gap-1">
                          {it.id && <Button size="sm" variant="ghost" title="Вставить в текст" aria-label={`Вставить картинку ${i + 1} в текст`} onClick={() => insertAtCursor(`![${it.caption}](media:${it.id})`)}><TextCursorInput className="h-4 w-4" /></Button>}
                          <Button size="sm" variant="ghost" aria-label={`Выше: картинка ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                          <Button size="sm" variant="ghost" aria-label={`Ниже: картинка ${i + 1}`} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                          <Button size="sm" variant="ghost" aria-label={`Убрать картинку ${i + 1}`} onClick={() => drop(it)}><Trash2 className="h-4 w-4" /></Button>
                        </span>
                      </div>
                      {it.file && <p className="text-xs text-muted [overflow-wrap:anywhere]">{it.file.name} · загрузится при сохранении</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card title="Параметры">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Вид">
                  <select className={`${selectCls} w-full`} value={f.kind} onChange={(e) => set({ kind: e.target.value as UpdateKind })}>
                    {(Object.keys(KIND) as UpdateKind[]).map((k) => <option key={k} value={k}>{KIND[k][0]}</option>)}
                  </select>
                </Field>
                <Field label="Среда">
                  <select className={`${selectCls} w-full`} value={f.environment} onChange={(e) => set({ environment: e.target.value as UpdateEnv })}>
                    {(Object.keys(ENV) as UpdateEnv[]).map((k) => <option key={k} value={k}>{ENV[k]}</option>)}
                  </select>
                </Field>
                <div className="col-span-2">
                  <Field label="Аудитория">
                    <select className={`${selectCls} w-full`} value={f.audience} onChange={(e) => set({ audience: e.target.value as UpdateAudience })}>
                      {(Object.keys(AUDIENCE) as UpdateAudience[]).map((k) => <option key={k} value={k}>{AUDIENCE[k]}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field label="Версия" hint="Номер выкатки, если есть">
                    <input className={inputCls} value={f.version} onChange={(e) => set({ version: e.target.value })} placeholder="2026.12.04-2" />
                  </Field>
                </div>
              </div>
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Разделы</legend>
                <div className="flex flex-wrap gap-1.5">
                  {AREAS.map((a) => {
                    const on = f.areas.includes(a);
                    return (
                      <button key={a} type="button" aria-pressed={on} onClick={() => set({ areas: on ? f.areas.filter((x) => x !== a) : [...f.areas, a] })} className={`h-8 rounded-full px-3 text-[13px] font-medium transition-colors ${on ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"}`}>
                        {a}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <Field label="Задачи" hint="Через запятую: T142, T145">
                <input className={inputCls} value={f.tasks} onChange={(e) => set({ tasks: e.target.value })} placeholder="T142" />
              </Field>
              <Field label="Пункты ТЗ" hint="Через запятую">
                <input className={inputCls} value={f.tz_refs} onChange={(e) => set({ tz_refs: e.target.value })} placeholder="12.7.3" />
              </Field>
              <Field label="Связи" hint="По одной ссылке в строке: PR, коммит или выкатка">
                <textarea className={textareaCls} rows={3} value={f.links} onChange={(e) => set({ links: e.target.value })} placeholder="https://github.com/mrkriodev/zapusk_frontend/pull/91" />
              </Field>
              {can.publish && (
                <Field label="Дата выпуска" hint="Для публикации; пусто — сейчас">
                  <input type="datetime-local" className={inputCls} value={f.released_at} onChange={(e) => set({ released_at: e.target.value })} />
                </Field>
              )}
            </div>
          </Card>

          <Card>
            <div className="space-y-3">
              {noMediaWarning && (
                <p role="status" data-testid="no-media-warning" className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-[13px] text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Новое или улучшение для пользователей без картинки. Сохранить можно, но со скриншотом запись понятнее.
                </p>
              )}
              {problems.length > 0 && (
                <div role="alert" data-testid="editor-problems" className="space-y-1 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
                  {problems.map((p) => <p key={p}>{p}</p>)}
                </div>
              )}
              {saveError && <ErrorBox error={saveError} />}
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void save("draft")}><Save className="h-4 w-4" /> {status === "draft" ? "Сохранить черновик" : "Сохранить"}</Button>
                {can.submit !== false && status === "draft" && <Button disabled={busy} onClick={() => void save("submit")}><Send className="h-4 w-4" /> На проверку</Button>}
                {can.publish && status !== "published" && status !== "archived" && <Button variant="primary" disabled={busy} onClick={() => void save("publish")}><Rocket className="h-4 w-4" /> Опубликовать</Button>}
                {initial && can.archive && status !== "archived" && <Button variant="ghost" disabled={busy} onClick={() => void archive()}><Archive className="h-4 w-4" /> В архив</Button>}
              </div>
              <p className="text-xs text-muted">На проверку и для публикации обязательны {FIELD.title}, {FIELD.summary} и хотя бы один раздел. Публикует только суперадминистратор.</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
