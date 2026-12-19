import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { lazyChunk } from "../../../utils/lazyChunk";
import { AlertTriangle, Boxes, Pencil, RefreshCw, Trash2, X } from "lucide-react";
import { flatPages, isLabObject, useGetProjectObjectsInfiniteQuery, type Project } from "../../../api/repository/ProjectsApi";
import {
  useCreateAssemblyMutation, useDeleteAssemblyMutation, useGetAssemblyPreviewQuery, useGetAssemblyQuery, useUpdateAssemblyMutation,
  type Assembly, type AssemblyPart, type AssemblyPreview, type PartIn,
} from "../../../api/repository/ProjectAssembliesApi";
import { assemblyRights, draftFromPart, draftToPart, isIdentity, matrixToPose, partColor, type PartDraft } from "../../../projects/assembly";
import { detailCode, errorText, fmtDateTime, httpStatus } from "../../../projects/roles";
import { danger, field, label, primary, secondary } from "../../../projects/styles";
import { getLocale, t } from "../../../i18n/i18n";
import type { ViewerPart } from "../../../viewer/assemblyScene";
import PartsEditor from "./PartsEditor";

// P3 (ТЗ 9.6.4): карточка сборки — /projects/:id/assemblies/:aid, создание — /projects/:id/assemblies/new.
// Превью: манифест …/preview + облегчённые сетки деталей в общем просмотрщике, у каждой детали свой цвет.
// Правка — PATCH с revision: устарел — 409 assembly_revision_conflict, предлагаем перечитать.

const AssemblyViewer = lazyChunk(() => import("../../../viewer/AssemblyViewer"));

const n3 = (v: number) => v.toLocaleString(getLocale(), { maximumFractionDigits: 3 });

type PartState = "ok" | "missing" | "no_cad" | "failed";

function partState(p: AssemblyPart, preview: AssemblyPreview | undefined, failed: Set<string>): PartState {
  if (p.status === "missing") return "missing";
  const pp = preview?.parts.find((x) => x.part_id === p.part_id);
  if (pp?.status === "no_cad") return "no_cad";
  if (failed.has(p.part_id)) return "failed";
  return "ok";
}

const STATE_TEXT: Record<Exclude<PartState, "ok">, string> = {
  missing: "Недоступна",
  no_cad: "Нет 3D-модели",
  failed: "Сетка не загрузилась",
};

function PartsList({ assembly, preview, failed }: { assembly: Assembly; preview?: AssemblyPreview; failed: Set<string> }) {
  const parts = assembly.parts ?? [];
  if (!parts.length) return <p data-testid="assembly-no-parts" className="rounded-xl bg-panel-2 px-3 py-2 text-sm text-ink-2">{t("В сборке пока нет деталей.")}</p>;
  return (
    <ol data-testid="assembly-parts" className="divide-y divide-line rounded-2xl bg-panel ring-1 ring-line/70">
      {parts.map((p, i) => {
        const state = partState(p, preview, failed);
        const pose = matrixToPose(p.transform);
        const shown = preview?.parts.find((x) => x.part_id === p.part_id)?.version ?? p.version;
        return (
          <li key={p.part_id} data-part={p.part_id} data-status={state} className="flex items-start gap-3 px-3 py-2.5">
            <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
              style={{ background: state === "missing" ? "var(--color-subtle)" : partColor(i) }}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className={`min-w-0 [overflow-wrap:anywhere] ${state === "missing" ? "text-ink-2" : "font-medium text-ink"}`}>
                  {state === "missing" ? t("Деталь недоступна") : p.title?.trim() || t("Без названия")}
                </span>
                {p.quantity > 1 && <span data-qty className="rounded-full bg-panel-2 px-2 py-0.5 text-xs font-medium text-ink-2">×{p.quantity}</span>}
                {state !== "ok" && (
                  <span data-state className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${state === "missing" ? "bg-warning-soft text-warning" : "bg-panel-2 text-muted"}`}>
                    {state === "missing" && <AlertTriangle className="h-3 w-3" />}{t(STATE_TEXT[state])}
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {state === "missing"
                  ? p.missing_reason === "deleted" ? t("Диалог удалён автором.") : t("Объект исключён из проекта или автор отозвал согласие. Деталь вернётся, когда объект снова включат.")
                  : <>
                      {shown != null ? t("версия {v}", { v: shown }) : t("последняя версия")}
                      {!isIdentity(p.transform) && <> · {t("смещение {x}, {y}, {z} мм", { x: n3(pose.x), y: n3(pose.y), z: n3(pose.z) })}{(pose.rx || pose.ry || pose.rz) ? ` · ${t("поворот {x}°, {y}°, {z}°", { x: n3(pose.rx), y: n3(pose.ry), z: n3(pose.rz) })}` : ""}</>}
                    </>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Preview({ project, assembly, onFailed }: { project: Project; assembly: Assembly; onFailed: (ids: string[]) => void }) {
  const { data: preview, isLoading, isError, refetch } = useGetAssemblyPreviewQuery({ projectId: project.id, assemblyId: assembly.id });
  const colors = useMemo(() => new Map((assembly.parts ?? []).map((p, i) => [p.part_id, partColor(i)])), [assembly.parts]);
  const parts: ViewerPart[] = useMemo(() => (preview?.parts ?? [])
    .filter((p) => p.status === "ok" && p.mesh_url)
    .map((p) => ({ partId: p.part_id, meshUrl: p.mesh_url as string, transform: p.transform, color: colors.get(p.part_id) ?? partColor(0) })), [preview, colors]);
  const key = `${assembly.id}:${preview?.revision ?? 0}:${parts.map((p) => `${p.meshUrl}@${p.color}`).join("|")}`;
  if (isLoading) return <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-panel text-sm text-muted ring-1 ring-line/70 sm:aspect-[16/9]">{t("Загрузка модели…")}</div>;
  if (isError) return (
    <div role="alert" className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-2xl bg-panel text-sm text-ink-2 ring-1 ring-line/70 sm:aspect-[16/9]">
      {t("Не удалось загрузить превью сборки.")}
      <button type="button" onClick={() => void refetch()} className={secondary}>{t("Повторить")}</button>
    </div>
  );
  if (!parts.length) return (
    <div data-testid="assembly-preview-empty" className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-2xl bg-panel p-6 text-center text-sm text-ink-2 ring-1 ring-line/70 sm:aspect-[16/9]">
      <Boxes className="h-8 w-8 text-muted" strokeWidth={1.4} />
      {t("Нет деталей с готовой 3D-моделью — превью появится, когда они будут.")}
    </div>
  );
  return (
    <Suspense fallback={<div className="aspect-[4/3] rounded-2xl bg-panel ring-1 ring-line/70 sm:aspect-[16/9]" />}>
      <AssemblyViewer key={key} parts={parts} sourceKey={key} label={t("3D-превью сборки «{title}»", { title: assembly.title })} onFailed={onFailed} />
    </Suspense>
  );
}

function Editor({ project, assembly, onDone, onCreated }: { project: Project; assembly: Assembly | null; onDone: () => void; onCreated: (id: string) => void }) {
  const objectsQ = useGetProjectObjectsInfiniteQuery(project.id);
  const objects = flatPages(objectsQ.data).filter(isLabObject);
  const [create, creating] = useCreateAssemblyMutation();
  const [update, updating] = useUpdateAssemblyMutation();
  const read = useGetAssemblyQuery({ projectId: project.id, assemblyId: assembly?.id ?? "" }, { skip: !assembly });
  const [title, setTitle] = useState(assembly?.title ?? "");
  const [description, setDescription] = useState(assembly?.description ?? "");
  const [parts, setParts] = useState<PartDraft[]>(() => (assembly?.parts ?? []).map(draftFromPart));
  const [partsTouched, setPartsTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<number | null>(null);
  const [conflict, setConflict] = useState(false);
  const busy = creating.isLoading || updating.isLoading || read.isFetching;

  const reset = (a: Assembly) => {
    setTitle(a.title); setDescription(a.description ?? ""); setParts((a.parts ?? []).map(draftFromPart)); setPartsTouched(false);
    setError(null); setInvalid(null); setConflict(false);
  };
  /** «Перечитать»: свежая сборка с сервера, несохранённые правки сбрасываются (новая revision — форма собирается заново) */
  const reread = async () => {
    const fresh = await read.refetch();
    if (fresh.data) reset(fresh.data);
  };

  const save = async () => {
    setError(null); setInvalid(null);
    if (!title.trim()) return setError(t("Укажите название сборки."));
    // у удалённого диалога object_id = null — такая деталь уходит из состава
    const kept = parts.filter((d) => d.objectId !== null);
    const body: PartIn[] = [];
    for (const [i, d] of kept.entries()) {
      const r = draftToPart(d, i);
      if ("error" in r) {
        setInvalid(parts.indexOf(d));
        return setError(t(r.error, r.vars));
      }
      body.push(r.part);
    }
    const desc = description.trim() || null;
    try {
      if (!assembly) {
        const made = await create({ projectId: project.id, title: title.trim(), description: desc, parts: body }).unwrap();
        onCreated(made.id);
        return;
      }
      const patch: { title?: string; description?: string | null; parts?: PartIn[] } = {};
      if (title.trim() !== assembly.title) patch.title = title.trim();
      if (desc !== (assembly.description ?? null)) patch.description = desc;
      if (partsTouched || kept.length !== parts.length) patch.parts = body;
      if (Object.keys(patch).length) await update({ projectId: project.id, assemblyId: assembly.id, revision: assembly.revision, ...patch }).unwrap();
      onDone();
    } catch (err) {
      if (detailCode(err) === "assembly_revision_conflict") return setConflict(true);
      const index = (err as { data?: { detail?: { index?: unknown } } })?.data?.detail?.index;
      if (typeof index === "number") {
        setInvalid(parts.indexOf(kept[index]));
        return setError(`${t("Деталь {n}", { n: index + 1 })}: ${errorText(err)}`);
      }
      setError(errorText(err));
    }
  };

  return (
    <form noValidate data-testid="assembly-form" onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex min-h-0 flex-1 flex-col">
      <div className="thin-scroll -mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        {conflict && (
          <div role="alert" data-testid="assembly-conflict" className="flex flex-wrap items-center gap-2 rounded-2xl bg-warning-soft px-3 py-2.5 text-sm text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <span className="min-w-0 flex-1 basis-56">{t("Сборку изменил другой участник. Перечитайте её — ваши несохранённые правки пропадут.")}</span>
            <button type="button" data-action="reread" disabled={read.isFetching} onClick={() => void reread()} className={secondary}><RefreshCw className="h-3.5 w-3.5" />{t("Перечитать")}</button>
          </div>
        )}
        <div>
          <label htmlFor="as-title" className={label}>{t("Название сборки")}</label>
          <input id="as-title" value={title} maxLength={200} autoFocus={!assembly} placeholder={t("Например, «Камера ЖРД»")} onChange={(e) => setTitle(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="as-desc" className={label}>{t("Описание")}</label>
          <textarea id="as-desc" value={description} maxLength={5000} rows={2} onChange={(e) => setDescription(e.target.value)} className={`${field} h-auto resize-y py-2.5`} />
        </div>
        <PartsEditor parts={parts} objects={objects} invalidIndex={invalid} onChange={(next) => { setParts(next); setPartsTouched(true); setInvalid(null); }} />
      </div>
      {error && <p role="alert" data-testid="assembly-error" className="mt-3 text-sm text-danger">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onDone} className={secondary}>{t("Отмена")}</button>
        <button type="submit" data-action="save-assembly" disabled={busy || conflict} className={primary}>{assembly ? t("Сохранить") : t("Создать сборку")}</button>
      </div>
    </form>
  );
}

function View({ project, assembly, onEdit, onClose }: { project: Project; assembly: Assembly; onEdit: () => void; onClose: () => void }) {
  const [askDelete, setAskDelete] = useState(false);
  const [remove, removing] = useDeleteAssemblyMutation();
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const preview = useGetAssemblyPreviewQuery({ projectId: project.id, assemblyId: assembly.id });
  const onFailed = useCallback((ids: string[]) => setFailed(new Set(ids)), []);
  // can_edit считает сервер по роли и автору; архив запрещает любые изменения
  const editable = assembly.can_edit && project.status !== "archived";

  const doDelete = async () => {
    try {
      await remove({ projectId: project.id, assemblyId: assembly.id }).unwrap();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setAskDelete(false);
    }
  };

  return (
    <>
      <div className="thin-scroll -mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span>{assembly.created_by ? t("автор @{handle}", { handle: assembly.created_by.handle }) : t("автор удалён")}</span>
          <span data-testid="assembly-count">{t("деталей: {n}", { n: assembly.parts_count })}</span>
          {assembly.missing_count > 0 && <span data-testid="assembly-missing-count" className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning"><AlertTriangle className="h-3 w-3" />{t("недоступно: {n}", { n: assembly.missing_count })}</span>}
          <span>{t("изменена {date}", { date: fmtDateTime(assembly.updated_at) })}</span>
        </p>
        {assembly.description && <p data-testid="assembly-description" className="whitespace-pre-line text-sm text-ink-2">{assembly.description}</p>}
        <Preview project={project} assembly={assembly} onFailed={onFailed} />
        <div>
          <h3 className="mb-2 text-sm font-medium text-ink">{t("Состав")}</h3>
          <PartsList assembly={assembly} preview={preview.data} failed={failed} />
        </div>
        {!editable && <p role="note" data-testid="assembly-readonly" className="rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-2">{project.status === "archived" ? t("Проект в архиве: сборки только для просмотра.") : t("Менять сборку может её автор, владелец или архитектор.")}</p>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {editable && !askDelete && <button type="button" data-action="delete-assembly" onClick={() => setAskDelete(true)} className={`${secondary} mr-auto text-danger hover:bg-danger-soft`}><Trash2 className="h-3.5 w-3.5" />{t("Удалить")}</button>}
        {askDelete && (
          <span role="group" data-testid="assembly-delete-confirm" className="mr-auto flex flex-wrap items-center gap-2 rounded-2xl bg-danger-soft py-1 pl-3 pr-1 text-xs text-ink">
            {t("Удалить сборку «{title}»? Объекты-детали останутся в проекте.", { title: assembly.title })}
            <button type="button" disabled={removing.isLoading} onClick={() => void doDelete()} className={danger}>{t("Удалить")}</button>
            <button type="button" onClick={() => setAskDelete(false)} className={secondary}>{t("Отмена")}</button>
          </span>
        )}
        <button type="button" onClick={onClose} className={secondary}>{t("Закрыть")}</button>
        {editable && <button type="button" data-action="edit-assembly" onClick={onEdit} className={primary}><Pencil className="h-3.5 w-3.5" />{t("Изменить")}</button>}
      </div>
    </>
  );
}

/** Карточка сборки поверх вкладки «Объекты»: просмотр, правка состава, создание (assemblyId = "new") */
export default function AssemblyCard({ project, assemblyId, onClose, onCreated }: {
  project: Project; assemblyId: string; onClose: () => void; onCreated: (id: string) => void;
}) {
  const isNew = assemblyId === "new";
  const { data: assembly, error, isLoading } = useGetAssemblyQuery({ projectId: project.id, assemblyId }, { skip: isNew });
  const [editing, setEditing] = useState(false);
  const canCreate = assemblyRights(project.my_role, project.status === "archived").create;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const heading = isNew ? t("Новая сборка") : assembly?.title ?? t("Сборка");

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="assembly-card-title" data-testid="assembly-card" data-assembly={assembly?.id ?? (isNew ? "new" : "")} data-mode={isNew || editing ? "edit" : "view"}
        className="relative flex max-h-[94vh] w-full flex-col rounded-t-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:max-w-3xl sm:rounded-3xl sm:p-6">
        <div className="mb-3 flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text"><Boxes className="h-4 w-4" strokeWidth={1.8} /></span>
          <h2 id="assembly-card-title" className="min-w-0 flex-1 text-lg font-medium tracking-tight text-ink [overflow-wrap:anywhere]">{heading}</h2>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="rounded-full p-1.5 text-muted hover:bg-panel-2 hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        {isLoading && <p className="py-8 text-center text-sm text-muted">{t("Загрузка…")}</p>}
        {error && <p role="alert" data-testid="assembly-missing" className="py-8 text-center text-sm text-ink-2">{httpStatus(error) === 404 ? t("Сборка не найдена: её удалили или у вас нет доступа к проекту.") : t("Не удалось загрузить сборку.")}</p>}
        {isNew && !canCreate && <p role="alert" data-testid="assembly-forbidden" className="py-8 text-center text-sm text-ink-2">{t("Создавать сборки могут владелец, архитектор и инженер.")}</p>}
        {isNew && canCreate && <Editor project={project} assembly={null} onDone={onClose} onCreated={onCreated} />}
        {assembly && (editing
          ? <Editor key={`${assembly.id}:${assembly.revision}`} project={project} assembly={assembly} onDone={() => setEditing(false)} onCreated={onCreated} />
          : <View project={project} assembly={assembly} onEdit={() => setEditing(true)} onClose={onClose} />)}
      </div>
    </div>
  );
}
