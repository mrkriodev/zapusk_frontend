import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { saveIntent } from "../auth/guard";
import { useLocation, useNavigate } from "react-router-dom";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import {
  AlertTriangle, FolderOpen, Loader2, LogIn, Trash2, Upload, UserPlus,
} from "lucide-react";
import Layout from "../components/Layout";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../components/pageLayout";
import { authStore, useAuth } from "../auth/authStore";
import { t } from "../i18n/i18n";
import {
  useCreateProjectMutation, useDeleteProjectMutation, useGetProjectsQuery, useGetUserFilesQuery, useRereadUserFileMutation,
} from "../api/repository/UserFilesApi";
import type { Project, UserFile } from "../types/apiTypes/UserFilesTypes";
import { ACCEPTED, CAD_FILES, CAE_FILES, CLOSED_EXTENSIONS, isScanImage, SCAN_IMAGES, SCAN_MIME, IGES_MODELS, KOMPAS_MODELS, OPTIONAL_DRAWINGS, PARASOLID_FILES } from "./formats";
import ClosedFormatHint from "./ClosedFormatHint";
import { DeleteFileModal, FileRow, UploadList } from "./fileParts";
import { useFileUploads, useUploadLimits } from "./uploads";
import RereadFileModal from "./RereadFileModal";
import DeleteProjectModal from "./DeleteProjectModal";
import { projectDeleteError, projectDeleteErrorText, useProjectDeleteSupported } from "./projectDelete";
import { errorText, formatSize } from "./texts";
import { hasPassport, PART_PASSPORT_ENABLED } from "./passport/passportFlag";
import { STUDIO_SHEETS_ENABLED, studioModes, studioParam, type StudioMode } from "../studio/sheets/studioSheetsFlag";
import SelectBox from "../components/SelectBox";

// D2: экран паспорта — отдельный чанк, грузится по кнопке «Технический паспорт»
const PartPassportModal = lazyChunk(() => import("./passport/PartPassportModal"));
const StudioFileWindow = lazyChunk(() => import("../studio/sheets/StudioFileWindow"));

function GuestState() {
  return (
    <div data-testid="user-files-guest" className="mt-6 flex flex-col items-center rounded-2xl bg-panel p-6 text-center ring-1 ring-line/70">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><FolderOpen className="h-6 w-6" strokeWidth={1.6} /></span>
      <p className="mt-4 text-lg font-medium text-ink">{t("Войдите, чтобы загружать свои файлы")}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{t("Файлы хранятся в личном ядре знаний аккаунта и доступны только вам и участникам проекта.")}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => { saveIntent("files"); authStore.openDialog("login", "create"); }} className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
          <LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войти")}
        </button>
        <button type="button" onClick={() => { saveIntent("files"); authStore.openDialog("register", "create"); }} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3">
          <UserPlus className="h-4 w-4" strokeWidth={1.8} />{t("Зарегистрироваться")}
        </button>
      </div>
    </div>
  );
}

/** «Мои файлы» (T146): загрузка в личное ядро знаний проекта, статус чтения, «Как я понял», удаление вместе с фрагментами. */
type ProjectItem = { id: string; role?: string; files_count?: number; created_at?: string };
// По умолчанию — только свои проекты (role owner): самый старый с файлами, иначе самый старый.
// Чужие (architect/engineer/viewer/auditor, у всех автопроект тоже «Мои файлы») выбираются только вручную в списке.
function defaultProject<P extends ProjectItem>(items: P[]): P | null {
  const own = items.filter((p) => p.role === "owner").sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  return own.find((p) => (p.files_count ?? 0) > 0) ?? own[0] ?? null;
}

export default function UserFilesPage() {
  const { token } = useAuth();
  const guest = !token;
  const projects = useGetProjectsQuery(undefined, { skip: guest });
  // T177: CDW/SPW/DXF/DWG принимаем, только если сервер включил формат; без ответа — подсказка, как раньше
  const limits = useUploadLimits(guest);
  const { enabledOptional, maxBytes, scans, attachable, tiffPages } = limits;
  const [scanAs, setScanAs] = useState<"drawing" | "photo">("drawing");
  const [createProject] = useCreateProjectMutation();
  const [projectId, setProjectId] = useState<string | null>(null);
  // Удалённые проекты (zapusk #174) скрыты сразу, не дожидаясь нового списка: иначе по старому кэшу выбрался бы удалённый
  const [gone, setGone] = useState<string[]>([]);
  const projectItems = useMemo(() => (projects.data?.items ?? []).filter((p) => !gone.includes(p.id)), [projects.data, gone]);
  const project = projectItems.find((p) => p.id === projectId) ?? defaultProject(projectItems);
  // Пока список проектов не пришёл, загрузка заблокирована: иначе ensureProject создал бы второй «Мои файлы»
  const projectsReady = projects.isSuccess;
  const activeId = project?.id ?? null;
  // Загружать файлы (kb_add, 9.6.2): owner, architect, engineer (editor — старое имя engineer); viewer и auditor — только чтение
  const canEdit = !project || !["viewer", "auditor"].includes(project.role);
  const files = useGetUserFilesQuery(activeId ?? undefined, { skip: guest || !activeId });
  const items = useMemo(() => files.data?.items ?? [], [files.data]);
  // Пока есть файлы в очереди или в чтении — вторая подписка на тот же запрос опрашивает список раз в 3 с
  const pending = items.some((f) => f.status === "queued" || f.status === "reading");
  useGetUserFilesQuery(activeId ?? undefined, { skip: guest || !activeId || !pending, pollingInterval: 3000 });

  const [drag, setDrag] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // Ссылка из уведомления: /account/knowledge?project={id}&file={id} — выбрать проект, раскрыть файл
  const location = useLocation();
  const navigate = useNavigate();
  const [deepSearch, setDeepSearch] = useState("");
  const [focusFile, setFocusFile] = useState<string | null>(null);
  // Список из кэша мог устареть: решаем по ответу запроса, начатого после перехода по ссылке
  const [focusReq, setFocusReq] = useState<string | undefined>(undefined);
  const [missingFile, setMissingFile] = useState(false);
  // С1: &studio=3d|sheet|1 — сразу открыть файл в Студии
  const [studioAsk, setStudioAsk] = useState<StudioMode | "auto" | null>(null);
  const [studioFile, setStudioFile] = useState<UserFile | null>(null);
  const [studioMode, setStudioMode] = useState<StudioMode | undefined>(undefined);
  if (location.search !== deepSearch) {
    setDeepSearch(location.search);
    const q = new URLSearchParams(location.search);
    const p = q.get("project");
    const f = q.get("file");
    if (p) setProjectId(p);
    if (f) { setFocusFile(f); setFocusReq(files.requestId); setMissingFile(false); setStudioAsk(STUDIO_SHEETS_ENABLED ? studioParam(q.get("studio")) : null); }
  }
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  if (focusFile && files.currentData && !files.isFetching && files.requestId !== focusReq) {
    setFocusFile(null);
    const found = files.currentData.items.find((f) => f.id === focusFile);
    if (found) {
      setOpenId(focusFile); setScrollTo(focusFile);
      if (studioAsk && studioModes(found).length) { setStudioFile(found); setStudioMode(studioAsk === "auto" ? undefined : studioAsk); }
    } else setMissingFile(true);
    setStudioAsk(null);
  }
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has("project") && !q.has("file") && !q.has("studio")) return;
    q.delete("project");
    q.delete("file");
    q.delete("studio");
    const rest = q.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : "", hash: location.hash }, { replace: true });
  }, [location.search, location.pathname, location.hash, navigate]);
  const refetchFiles = files.refetch;
  const filesStarted = !files.isUninitialized;
  useEffect(() => {
    if (focusFile && filesStarted) void refetchFiles();
  }, [focusFile, filesStarted, refetchFiles]);
  const scrolled = useRef<string | null>(null);
  useEffect(() => {
    if (!scrollTo || scrolled.current === `${deepSearch}|${scrollTo}`) return;
    const row = document.querySelector(`[data-file="${CSS.escape(scrollTo)}"]`);
    if (!row) return;
    scrolled.current = `${deepSearch}|${scrollTo}`;
    row.scrollIntoView({ block: "center" });
  }, [scrollTo, deepSearch, items]);
  const [deleting, setDeleting] = useState<UserFile | null>(null);
  const [passportFile, setPassportFile] = useState<UserFile | null>(null);
  // Перечитывание (zapusk #103): 409 confirmed_values → окно подтверждения → повтор с force=true
  const [rereadFile, rereadState] = useRereadUserFileMutation();
  const [rereadAsk, setRereadAsk] = useState<{ file: UserFile; confirmed: number } | null>(null);
  const [rereadErrors, setRereadErrors] = useState<Record<string, string | null>>({});
  const isOwner = project?.role === "owner";
  const reread = async (file: UserFile, force = false): Promise<string | null> => {
    setRereadErrors((prev) => ({ ...prev, [file.id]: null }));
    try {
      await rereadFile({ id: file.id, force }).unwrap();
      if (openId === file.id) setOpenId(null);
      setRereadAsk(null);
      return null;
    } catch (e) {
      const detail = ((e as FetchBaseQueryError).data as { detail?: { code?: string; message?: string; confirmed?: number } } | undefined)?.detail;
      if (!force && detail?.code === "confirmed_values") {
        setRereadAsk({ file, confirmed: detail.confirmed ?? 0 });
        return null;
      }
      const text = errorText(detail?.code ?? "network", detail?.message);
      if (!force) setRereadErrors((prev) => ({ ...prev, [file.id]: text }));
      return text;
    }
  };
  // Удаление проекта (zapusk #174): DELETE → пустой удалён; 409 project_not_empty → окно «В проекте N файлов…» → ?cascade=files
  const canDeleteProject = useProjectDeleteSupported() && isOwner;
  const [deleteProject, deleteProjectState] = useDeleteProjectMutation();
  const [projectAsk, setProjectAsk] = useState<{ project: Project; files: number } | null>(null);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectDeleted, setProjectDeleted] = useState<string | null>(null);
  const projectGone = (p: Project) => {
    setGone((prev) => [...prev, p.id]);
    setProjectAsk(null);
    setProjectId(null);
    setOpenId(null);
    setProjectDeleted(p.title);
  };
  const removeProject = async (p: Project, cascade = false): Promise<string | null> => {
    setProjectError(null);
    setProjectDeleted(null);
    try {
      await deleteProject({ id: p.id, cascade }).unwrap();
      projectGone(p);
      return null;
    } catch (e) {
      const err = projectDeleteError(e);
      if (err.status === 404) { projectGone(p); return null; }  // уже удалён (другая вкладка)
      if (!cascade && err.code === "project_not_empty") {
        setProjectAsk({ project: p, files: err.files ?? p.files_count ?? items.length });
        return null;
      }
      const text = projectDeleteErrorText(err);
      if (!cascade) setProjectError(text);
      return text;
    }
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const creating = useRef<Promise<string> | null>(null);
  const ensureProject = useCallback(async () => {
    if (activeId) return activeId;
    // Второй вызов во время создания ждёт тот же проект, а не создаёт ещё один
    if (!creating.current) {
      creating.current = (async () => {
        const fresh = (await projects.refetch().unwrap()).items.filter((p) => !gone.includes(p.id));
        const existing = defaultProject(fresh);
        const id = existing?.id ?? (await createProject({ title: t("Мои файлы") }).unwrap()).id;
        setProjectId(id);
        return id;
      })().finally(() => { creating.current = null; });
    }
    return creating.current;
  }, [activeId, createProject, projects, gone]);

  const { uploads, hints, addFiles, hideUpload, hideHint, busy: uploading } = useFileUploads({ limits, resolveProject: ensureProject, imagesAsAttachment: scanAs === "photo" && attachable.size > 0 });

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDrag(false);
    if (canEdit && projectsReady && event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  };

  const status = (files.error as FetchBaseQueryError | undefined)?.status ?? (projects.error as FetchBaseQueryError | undefined)?.status;
  const notConnected = status === 404 || status === 405 || status === 501;

  return (
    <Layout liftContent={false}>
      {/* T171: Layout — h-dvh overflow-hidden, прокрутка у страницы (как у Тарифа, Настроек, Уведомлений) */}
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6" data-user-files-scroll>
      <div className="mx-auto max-w-4xl" data-user-files>
        {/* 22.12: большой h1 как у «Настроек», в шапке названия нет; контент под кнопками шапки (liftContent={false}) */}
        <h1 className={ACCOUNT_H1}>{t("Мои файлы")}</h1>
        <p data-header-clear className={`${ACCOUNT_INTRO} max-w-2xl`}>
          {t("Записки, чертежи, таблицы и модели проекта — ваше личное ядро знаний. Лаборатория и поиск берут из них значения со ссылкой на место в файле. В общее ядро ЗАПУСК файлы не попадают.")}
        </p>
        {guest ? <GuestState /> : (
          <>
            {(projectItems.length > 1 || (!project && projectItems.length > 0) || (canDeleteProject && project)) && (
              <div data-project-bar className="mt-4 flex flex-wrap items-end gap-2">
                {projectItems.length > 1 || !project ? (
                  <label className="flex min-w-0 max-w-xs flex-1 flex-col gap-1 text-xs text-muted sm:flex-none sm:basis-80">
                    {t("Проект")}
                    <SelectBox value={activeId ?? ""} onChange={(event) => { setProjectId(event.target.value); setOpenId(null); setProjectError(null); }} variant="compact">
                      {!project && <option value="">{t("Мои файлы")}</option>}
                      {projectItems.map((p) => <option key={p.id} value={p.id}>{p.role === "owner" ? p.title : t("{title} — общий доступ", { title: p.title })}</option>)}
                    </SelectBox>
                  </label>
                ) : (
                  <p className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    {t("Проект")}
                    <span data-project-title className="py-2 text-sm font-medium text-ink [overflow-wrap:anywhere]">{project.title}</span>
                  </p>
                )}
                {canDeleteProject && project && (
                  <button type="button" data-delete-project onClick={() => void removeProject(project)}
                    disabled={deleteProjectState.isLoading || uploading}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-danger ring-1 ring-line transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
                    {deleteProjectState.isLoading && !projectAsk
                      ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                      : <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />}
                    {t("Удалить проект")}
                  </button>
                )}
              </div>
            )}
            {projectError && <p role="alert" data-delete-project-error className="mt-2 text-sm text-danger">{projectError}</p>}
            {projectDeleted && <p role="status" data-project-deleted className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">{t("Проект «{title}» удалён", { title: projectDeleted })}</p>}
            {project && project.role !== "owner" && canEdit && (
              <p data-foreign-project role="note" className="mt-3 flex items-start gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-ink ring-1 ring-warning/40">
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>{t("Это чужой проект: загруженные сюда файлы принадлежат его владельцу и занимают его место. Их видят все участники проекта, удалить файл может владелец или тот, кто его загрузил. Для личных файлов выберите свой проект.")}</span>
              </p>
            )}
            {canEdit ? (
              <div data-dropzone data-drag={drag || undefined} data-disabled={!projectsReady || undefined} aria-busy={!projectsReady || undefined}
                onDragOver={(event) => { event.preventDefault(); if (projectsReady) setDrag(true); }}
                onDragLeave={() => setDrag(false)} onDrop={onDrop}
                className={`mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${drag ? "border-accent bg-accent-soft" : "border-line-strong bg-panel"}`}>
                <Upload aria-hidden="true" className="h-7 w-7 text-ink-2" strokeWidth={1.6} />
                <p className="mt-2 text-[15px] font-medium text-ink">{t("Перетащите файлы сюда")}</p>
                <p className="mt-1 text-xs text-muted">{t("PDF, DOCX, XLSX, CSV, STEP, STL, 3MF, OBJ — до {size} каждый", { size: formatSize(maxBytes) })}</p>
                {OPTIONAL_DRAWINGS.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-optional-formats>
                    {t("Чертежи и спецификации: {list}", { list: OPTIONAL_DRAWINGS.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {IGES_MODELS.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-iges-models>
                    {t("3D-модели: {list}", { list: IGES_MODELS.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {KOMPAS_MODELS.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-kompas-models>
                    {t("Модели КОМПАС-3D, только свойства и картинка: {list}", { list: KOMPAS_MODELS.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {CAD_FILES.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-cad-files>
                    {t("NX, SolidWorks, T-FLEX, Inventor, для расчётов нужен STEP: {list}", { list: CAD_FILES.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {PARASOLID_FILES.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-parasolid-files>
                    {t("Parasolid, только сведения о файле: {list}", { list: PARASOLID_FILES.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {CAE_FILES.some((ext) => enabledOptional.has(ext)) && (
                  <p className="text-xs text-muted" data-cae-files>
                    {t("Расчётные модели Abaqus, Nastran и VTK: {list}", { list: CAE_FILES.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                {scans.size > 0 && (
                  <>
                    <p className="text-xs text-muted" data-scan-images>
                      {t("Сканы и фото чертежей: {list}", { list: SCAN_IMAGES.filter((ext) => scans.has(ext) && ext !== ".jpeg" && ext !== ".tiff").map((ext) => (ext === ".tif" ? "TIFF" : ext.slice(1).toUpperCase())).join(", ") })}
                      {tiffPages.accept && tiffPages.read ? `; ${t("в TIFF до {max} стр., распознаются первые {n}", { max: tiffPages.accept, n: tiffPages.read })}` : ""}
                    </p>
                    {attachable.size > 0 && <fieldset data-scan-as className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
                      <legend className="sr-only">{t("Что делать с картинками")}</legend>
                      <span aria-hidden="true" className="text-muted">{t("Картинки:")}</span>
                      {(["drawing", "photo"] as const).map((v) => (
                        <label key={v} className="flex cursor-pointer items-center gap-1.5">
                          <input type="radio" name="scan-as" value={v} checked={scanAs === v} onChange={() => setScanAs(v)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
                          {v === "drawing" ? t("прочитать как чертёж") : t("просто фото")}
                        </label>
                      ))}
                    </fieldset>}
                  </>
                )}
                <button type="button" disabled={!projectsReady} onClick={() => inputRef.current?.click()}
                  className="mt-3 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
                  {t("Выбрать файлы")}
                </button>
                <input ref={inputRef} type="file" multiple hidden data-file-input disabled={!projectsReady} accept={[...ACCEPTED.filter((ext) => !isScanImage(ext) || scans.has(ext)), ...(scans.size ? SCAN_MIME : []), ...CLOSED_EXTENSIONS].join(",")}
                  onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />
              </div>
            ) : (
              <p className="mt-4 rounded-2xl bg-panel px-4 py-3 text-sm text-muted ring-1 ring-line/70">{t("У вас доступ только для чтения: загружать и подтверждать значения может владелец или редактор проекта.")}</p>
            )}

            {hints.length > 0 && <div className="mt-3 space-y-2">{hints.map((h) => (
              <ClosedFormatHint key={h.uid} name={h.name} cad={h.cad} drawing={h.drawing} onClose={() => hideHint(h.uid)} />
            ))}</div>}

            <UploadList uploads={uploads} onHide={hideUpload} />

            <h2 className="mt-6 text-[15px] font-medium text-ink">{t("Файлы")}{items.length ? ` · ${items.length}` : ""}</h2>
            {missingFile && <p role="status" data-testid="files-unavailable" className="mt-2 text-sm text-muted">{t("Объект недоступен")}</p>}
            {notConnected ? (
              <p data-not-connected className="mt-2 text-sm text-muted">{t("Загрузка файлов на сервере пока не включена.")}</p>
            ) : files.isError || projects.isError ? (
              <p role="alert" className="mt-2 text-sm text-danger">
                {t("Не удалось загрузить список файлов.")}{" "}
                <button type="button" onClick={() => { void projects.refetch(); if (activeId) void files.refetch(); }} className="font-medium text-accent-text underline">{t("Повторить")}</button>
              </p>
            ) : files.isLoading || projects.isLoading ? (
              <p className="mt-2 text-sm text-muted">{t("Загружаем…")}</p>
            ) : items.length === 0 ? (
              <p data-empty className="mt-2 text-sm text-muted">{t("Пока нет файлов. Начните с расчётной записки или таблицы параметров.")}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {items.map((file) => (
                  <FileRow key={file.id} file={file} canEdit={canEdit} open={openId === file.id}
                    onToggle={() => setOpenId((prev) => (prev === file.id ? null : file.id))} onDelete={() => setDeleting(file)}
                    onReread={isOwner && file.status !== "queued" && file.status !== "reading" ? () => void reread(file) : undefined}
                    rereading={rereadState.isLoading && rereadState.originalArgs?.id === file.id} rereadError={rereadErrors[file.id]}
                    onPassport={PART_PASSPORT_ENABLED && hasPassport(file) ? () => setPassportFile(file) : undefined}
                    onStudio={STUDIO_SHEETS_ENABLED && studioModes(file).length > 0 ? () => { setStudioMode(undefined); setStudioFile(file); } : undefined} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      </main>
      {rereadAsk && <RereadFileModal file={rereadAsk.file} confirmed={rereadAsk.confirmed} onCancel={() => setRereadAsk(null)}
        onConfirm={() => reread(rereadAsk.file, true)} />}
      {projectAsk && <DeleteProjectModal project={projectAsk.project} files={projectAsk.files} onCancel={() => setProjectAsk(null)}
        onConfirm={() => removeProject(projectAsk.project, true)} />}
      {passportFile && (
        <Suspense fallback={null}>
          <PartPassportModal file={passportFile} canEdit={canEdit} onClose={() => setPassportFile(null)}
            onReread={isOwner && passportFile.status !== "queued" && passportFile.status !== "reading" ? () => void reread(passportFile) : undefined} />
        </Suspense>
      )}
      {studioFile && (
        <Suspense fallback={null}>
          <StudioFileWindow file={studioFile} mode={studioMode} canEdit={canEdit} onClose={() => setStudioFile(null)}
            onReread={isOwner && studioFile.status !== "queued" && studioFile.status !== "reading" ? () => void reread(studioFile) : undefined} />
        </Suspense>
      )}
      {deleting && <DeleteFileModal file={deleting} onCancel={() => setDeleting(null)} onDone={() => { if (openId === deleting.id) setOpenId(null); setDeleting(null); }} />}
    </Layout>
  );
}
