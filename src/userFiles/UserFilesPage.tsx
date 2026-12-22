import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { saveIntent } from "../auth/guard";
import { useDispatch } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import {
  ClipboardList, AlertTriangle, CheckCircle2, ChevronDown, Clock, FileText, FolderOpen, Loader2, LogIn, RotateCw, Table2, Trash2, Upload, UserPlus, X, Box,
} from "lucide-react";
import Layout from "../components/Layout";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../components/pageLayout";
import { authStore, useAuth } from "../auth/authStore";
import { t } from "../i18n/i18n";
import {
  invalidateUserFiles, uploadUserFile, UploadError, useCreateProjectMutation, useDeleteProjectMutation, useDeleteUserFileMutation, useGetProjectsQuery,
  useGetUserFileFormatsQuery, useGetUserFilesQuery, useRereadUserFileMutation,
} from "../api/repository/UserFilesApi";
import type { Project, UserFile } from "../types/apiTypes/UserFilesTypes";
import { acceptedNow, ACCEPTED, checkFile, CLOSED_EXTENSIONS, extOf, MAX_FILE_BYTES, OPTIONAL_ACCEPTED, type CadSystem } from "./formats";
import ClosedFormatHint from "./ClosedFormatHint";
import FileCard from "./FileCard";
import RereadFileModal from "./RereadFileModal";
import DeleteProjectModal from "./DeleteProjectModal";
import { projectDeleteError, projectDeleteErrorText, useProjectDeleteSupported } from "./projectDelete";
import { errorText, formatDate, formatSize, STATUS_LABEL } from "./texts";
import { hasPassport, PART_PASSPORT_ENABLED } from "./passport/passportFlag";

// D2: экран паспорта — отдельный чанк, грузится по кнопке «Технический паспорт»
const PartPassportModal = lazyChunk(() => import("./passport/PartPassportModal"));

type Upload = {
  uid: string;
  name: string;
  size: number;
  loaded: number;
  state: "uploading" | "error";
  error?: string;
  abort?: () => void;
};
type Hint = { uid: string; name: string; cad: CadSystem; drawing: boolean };

const STATUS_TONE: Record<UserFile["status"], string> = {
  queued: "bg-panel-2 text-ink-2 ring-line",
  reading: "bg-accent-soft text-accent-text ring-accent/30",
  ready: "bg-success-soft text-ink ring-success/40",
  partial: "bg-warning-soft text-warning ring-warning/40",
  error: "bg-danger-soft text-danger ring-danger/40",
};

function StatusIcon({ status }: { status: UserFile["status"] }) {
  const cls = "h-3.5 w-3.5 shrink-0";
  if (status === "reading") return <Loader2 aria-hidden="true" className={`${cls} animate-spin`} />;
  if (status === "queued") return <Clock aria-hidden="true" className={cls} />;
  if (status === "ready") return <CheckCircle2 aria-hidden="true" className={cls} />;
  return <AlertTriangle aria-hidden="true" className={cls} />;
}

function KindIcon({ file }: { file: UserFile }) {
  const cls = "h-5 w-5";
  if (file.kind === "model3d" || [".step", ".stp", ".stl", ".3mf", ".obj"].includes(file.ext)) return <Box aria-hidden="true" className={cls} strokeWidth={1.6} />;
  if (file.kind === "table" || [".xlsx", ".csv"].includes(file.ext)) return <Table2 aria-hidden="true" className={cls} strokeWidth={1.6} />;
  return <FileText aria-hidden="true" className={cls} strokeWidth={1.6} />;
}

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

function DeleteFileModal({ file, onCancel, onDone }: { file: UserFile; onCancel: () => void; onDone: () => void }) {
  const [remove, state] = useDeleteUserFileMutation();
  const [error, setError] = useState<string | null>(null);
  const busy = state.isLoading;
  const confirm = async () => {
    setError(null);
    try {
      await remove(file.id).unwrap();
      onDone();
    } catch (e) {
      const err = e as FetchBaseQueryError;
      if (err.status === 404) return onDone();
      const code = (err.data as { detail?: { code?: string } } | undefined)?.detail?.code;
      setError(code === "file_busy" ? errorText(code) : t("Не удалось удалить файл. Попробуйте ещё раз."));
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={busy ? undefined : onCancel} />
      <div role="alertdialog" aria-modal="true" aria-labelledby="delete-file-title" aria-describedby="delete-file-text" className="relative w-full max-w-sm rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-danger-soft"><Trash2 className="h-5 w-5 text-danger" strokeWidth={1.8} /></div>
        <h2 id="delete-file-title" className="mb-2 text-xl font-medium tracking-tight text-ink">{t("Удалить файл?")}</h2>
        <p id="delete-file-text" className="mb-6 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">
          {t("Файл «{name}» будет удалён безвозвратно. Удалятся и фрагменты из поиска, и подтверждённые значения.", { name: file.name })}
        </p>
        {error && <p role="alert" data-delete-error className="-mt-3 mb-4 text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-60">{t("Отмена")}</button>
          <button type="button" data-confirm-delete onClick={confirm} disabled={busy} autoFocus className="flex-1 rounded-full bg-danger-strong py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-danger-strong-hover enabled:active:bg-danger-strong-active disabled:opacity-60">
            {busy ? t("Удаление…") : t("Удалить")}
          </button>
        </div>
      </div>
    </div>
  );
}

type RowProps = {
  file: UserFile; canEdit: boolean; open: boolean; onToggle: () => void; onDelete: () => void;
  /** Только владельцу проекта и не во время чтения */
  onReread?: () => void; rereading?: boolean; rereadError?: string | null;
  /** D2: технический паспорт поверх чертежа (флаг VITE_PART_PASSPORT_ENABLED) */
  onPassport?: () => void;
};

function FileRow({ file, canEdit, open, onToggle, onDelete, onReread, rereading, rereadError, onPassport }: RowProps) {
  const readable = file.status === "ready" || file.status === "partial";
  const counts = [
    file.chunks != null ? t("фрагментов: {n}", { n: file.chunks }) : null,
    readable ? t("значений: {n}", { n: file.values_total }) : null,
    readable && file.values_confirm > 0 ? t("ждут подтверждения: {n}", { n: file.values_confirm }) : null,
  ].filter(Boolean);
  return (
    <li data-file={file.id} data-status={file.status} className="rounded-2xl bg-panel ring-1 ring-line/70">
      <div className="flex items-start gap-3 p-3 sm:p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-panel-2 text-ink-2"><KindIcon file={file} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink [overflow-wrap:anywhere]">{file.name}</p>
          <p className="mt-0.5 text-xs text-muted">{formatSize(file.size)} · {formatDate(file.created_at)}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span data-status-badge className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ring-1 ${STATUS_TONE[file.status]}`}>
              <StatusIcon status={file.status} />{t(STATUS_LABEL[file.status])}
            </span>
            {counts.length > 0 && <span data-counts className="text-muted">{counts.join(" · ")}</span>}
          </div>
          {file.error_code && <p data-file-error className="mt-1 text-xs text-danger">{errorText(file.error_code)}</p>}
          {rereadError && <p role="alert" data-reread-row-error className="mt-1 text-xs text-danger">{rereadError}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {readable && (
            <button type="button" data-open-card onClick={onToggle} aria-expanded={open}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
              <span className="max-sm:sr-only">{t("Как я понял")}</span>
              <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
          {onPassport && readable && (
            <button type="button" data-open-passport onClick={onPassport} title={t("Технический паспорт")} aria-label={t("Технический паспорт «{name}»", { name: file.name })}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-text transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
              <ClipboardList aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
              <span className="max-sm:sr-only">{t("Технический паспорт")}</span>
            </button>
          )}
          {onReread && (
            <button type="button" data-reread onClick={onReread} disabled={rereading} title={t("Перечитать")} aria-label={t("Перечитать «{name}»", { name: file.name })}
              className="rounded-full p-2 text-muted transition-colors hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
              <RotateCw aria-hidden="true" className={`h-4 w-4 ${rereading ? "animate-spin" : ""}`} strokeWidth={1.8} />
            </button>
          )}
          {canEdit && (
            <button type="button" data-delete onClick={onDelete} aria-label={t("Удалить «{name}»", { name: file.name })}
              className="rounded-full p-2 text-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-accent">
              <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>
      {open && readable && <div className="px-3 pb-3 sm:px-4 sm:pb-4"><FileCard file={file} canEdit={canEdit} /></div>}
    </li>
  );
}

let uidSeq = 0;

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
  const dispatch = useDispatch();
  const projects = useGetProjectsQuery(undefined, { skip: guest });
  // T177: CDW/SPW/DXF/DWG принимаем, только если сервер включил формат; без ответа — подсказка, как раньше
  const formats = useGetUserFileFormatsQuery(undefined, { skip: guest });
  const enabledOptional = useMemo(() => new Set((formats.data?.items ?? [])
    .filter((f) => f.enabled && (OPTIONAL_ACCEPTED as readonly string[]).includes(f.ext?.toLowerCase()))
    .map((f) => f.ext.toLowerCase())), [formats.data]);
  // Лимит файла: max_bytes формата из ответа, иначе общий max_bytes, иначе 100 МБ (P0)
  const positive = (n: number | null | undefined) => (typeof n === "number" && n > 0 ? n : undefined);
  const maxBytes = positive(formats.data?.max_bytes) ?? MAX_FILE_BYTES;
  const limitFor = (name: string) => {
    const ext = extOf(name);
    return positive(formats.data?.items.find((f) => f.ext?.toLowerCase() === ext)?.max_bytes) ?? maxBytes;
  };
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

  const [uploads, setUploads] = useState<Upload[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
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
  if (location.search !== deepSearch) {
    setDeepSearch(location.search);
    const q = new URLSearchParams(location.search);
    const p = q.get("project");
    const f = q.get("file");
    if (p) setProjectId(p);
    if (f) { setFocusFile(f); setFocusReq(files.requestId); setMissingFile(false); }
  }
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  if (focusFile && files.currentData && !files.isFetching && files.requestId !== focusReq) {
    setFocusFile(null);
    if (files.currentData.items.some((f) => f.id === focusFile)) { setOpenId(focusFile); setScrollTo(focusFile); }
    else setMissingFile(true);
  }
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has("project") && !q.has("file")) return;
    q.delete("project");
    q.delete("file");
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
  const aborts = useRef(new Set<() => void>());
  useEffect(() => () => aborts.current.forEach((abort) => abort()), []);

  const patch = (uid: string, next: Partial<Upload>) => setUploads((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...next } : u)));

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

  const addFiles = async (list: FileList | File[]) => {
    const accepted: { file: File; uid: string }[] = [];
    for (const file of Array.from(list)) {
      const uid = `u${++uidSeq}`;
      const check = checkFile(file, limitFor(file.name), enabledOptional);
      if (check.ok) { accepted.push({ file, uid }); continue; }
      if (check.reason === "closed") { setHints((prev) => [{ uid, name: file.name, cad: check.cad, drawing: check.drawing }, ...prev]); continue; }
      const error = check.reason === "too_big" ? t("Файл больше {size}", { size: formatSize(check.limit) })
        : check.reason === "empty" ? t("Файл пустой")
        : t("Формат {ext} не читается. Подойдут: {list}", { ext: check.ext || "?", list: acceptedNow(enabledOptional).join(" ") });
      setUploads((prev) => [{ uid, name: file.name, size: file.size, loaded: 0, state: "error", error }, ...prev]);
    }
    if (!accepted.length) return;
    setUploads((prev) => [...accepted.map(({ file, uid }) => ({ uid, name: file.name, size: file.size, loaded: 0, state: "uploading" as const })), ...prev]);
    let pid: string;
    try {
      pid = await ensureProject();
    } catch {
      accepted.forEach(({ uid }) => patch(uid, { state: "error", error: t("Не удалось создать проект для файлов") }));
      return;
    }
    // По одному: большие файлы не делят канал, прогресс понятнее
    for (const { file, uid } of accepted) {
      const handle = uploadUserFile(file, pid, (loaded, total) => patch(uid, { loaded: Math.min(loaded, total) }));
      aborts.current.add(handle.abort);
      patch(uid, { abort: handle.abort });
      try {
        await handle.promise;
        setUploads((prev) => prev.filter((u) => u.uid !== uid));
        dispatch(invalidateUserFiles());
      } catch (e) {
        const err = e as UploadError;
        if (err.code === "aborted") setUploads((prev) => prev.filter((u) => u.uid !== uid));
        else patch(uid, { state: "error", error: errorText(err.code, err.message) });
      } finally {
        aborts.current.delete(handle.abort);
      }
    }
  };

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
                    <select value={activeId ?? ""} onChange={(event) => { setProjectId(event.target.value); setOpenId(null); setProjectError(null); }}
                      className="rounded-xl bg-panel-2 px-3 py-2 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-accent">
                      {!project && <option value="">{t("Мои файлы")}</option>}
                      {projectItems.map((p) => <option key={p.id} value={p.id}>{p.role === "owner" ? p.title : t("{title} — общий доступ", { title: p.title })}</option>)}
                    </select>
                  </label>
                ) : (
                  <p className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                    {t("Проект")}
                    <span data-project-title className="py-2 text-sm font-medium text-ink [overflow-wrap:anywhere]">{project.title}</span>
                  </p>
                )}
                {canDeleteProject && project && (
                  <button type="button" data-delete-project onClick={() => void removeProject(project)}
                    disabled={deleteProjectState.isLoading || uploads.some((u) => u.state === "uploading")}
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
                {enabledOptional.size > 0 && (
                  <p className="text-xs text-muted" data-optional-formats>
                    {t("Чертежи и спецификации: {list}", { list: OPTIONAL_ACCEPTED.filter((ext) => enabledOptional.has(ext)).map((ext) => ext.slice(1).toUpperCase()).join(", ") })}
                  </p>
                )}
                <button type="button" disabled={!projectsReady} onClick={() => inputRef.current?.click()}
                  className="mt-3 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
                  {t("Выбрать файлы")}
                </button>
                <input ref={inputRef} type="file" multiple hidden data-file-input disabled={!projectsReady} accept={[...ACCEPTED, ...CLOSED_EXTENSIONS].join(",")}
                  onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />
              </div>
            ) : (
              <p className="mt-4 rounded-2xl bg-panel px-4 py-3 text-sm text-muted ring-1 ring-line/70">{t("У вас доступ только для чтения: загружать и подтверждать значения может владелец или редактор проекта.")}</p>
            )}

            {hints.length > 0 && <div className="mt-3 space-y-2">{hints.map((h) => (
              <ClosedFormatHint key={h.uid} name={h.name} cad={h.cad} drawing={h.drawing} onClose={() => setHints((prev) => prev.filter((x) => x.uid !== h.uid))} />
            ))}</div>}

            {uploads.length > 0 && (
              <ul className="mt-3 space-y-2" aria-label={t("Загрузки")}>
                {uploads.map((u) => {
                  const pct = u.size ? Math.round((u.loaded / u.size) * 100) : 0;
                  return (
                    <li key={u.uid} data-upload={u.state} className={`rounded-2xl px-4 py-3 text-sm ring-1 ${u.state === "error" ? "bg-danger-soft ring-danger/40" : "bg-panel ring-line/70"}`}>
                      <div className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 font-medium text-ink [overflow-wrap:anywhere]">{u.name}</span>
                        <span className="shrink-0 text-xs text-muted">{u.state === "uploading" ? `${pct} %` : formatSize(u.size)}</span>
                        <button type="button" aria-label={u.state === "uploading" ? t("Отменить загрузку") : t("Скрыть")}
                          onClick={() => (u.state === "uploading" ? u.abort?.() : setUploads((prev) => prev.filter((x) => x.uid !== u.uid)))}
                          className="-m-1 shrink-0 rounded-full p-1 text-muted hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
                          <X aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                      {u.state === "uploading" ? (
                        <div role="progressbar" aria-label={t("Загрузка «{name}»", { name: u.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                          className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-3">
                          <div className="h-full rounded-full bg-accent-strong transition-[width]" style={{ width: `${pct}%` }} />
                        </div>
                      ) : <p role="alert" className="mt-1 text-xs text-danger">{u.error}</p>}
                    </li>
                  );
                })}
              </ul>
            )}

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
                    onPassport={PART_PASSPORT_ENABLED && hasPassport(file) ? () => setPassportFile(file) : undefined} />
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
      {deleting && <DeleteFileModal file={deleting} onCancel={() => setDeleting(null)} onDone={() => { if (openId === deleting.id) setOpenId(null); setDeleting(null); }} />}
    </Layout>
  );
}
