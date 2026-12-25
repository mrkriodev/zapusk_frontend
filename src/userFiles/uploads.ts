import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { t } from "../i18n/i18n";
import { invalidateUserFiles, uploadUserFile, UploadError, useGetUserFileFormatsQuery } from "../api/repository/UserFilesApi";
import { acceptedNow, checkFile, extOf, MAX_FILE_BYTES, OPTIONAL_ACCEPTED, type CadSystem } from "./formats";
import { formatSize } from "./texts";
import { fileErrorText } from "./fileErrors";
import { holdUnload, updateScoped, useScopedUploads, type Scope } from "./uploadStore";

// Очередь загрузки «Моих файлов» и вкладки «Файлы» проекта: лимиты с сервера, проверка до отправки, ход по каждому файлу.

export type Upload = {
  uid: string;
  name: string;
  size: number;
  loaded: number;
  state: "uploading" | "error";
  /** Ход загрузки: ждёт места в очереди, передаётся, все байты ушли и сервер проверяет файл */
  phase?: "queued" | "sending" | "checking";
  error?: string;
  abort?: () => void;
  /** «В задачу #3» — у загрузок в задачу на вкладке «Файлы» */
  note?: string;
};
export type Hint = { uid: string; name: string; cad: CadSystem; drawing: boolean };

/** T177: форматы и лимиты, которые сервер принимает сейчас. CDW/SPW/DXF/DWG — только если сервер их включил;
 *  лимит файла — max_bytes формата, иначе общий max_bytes, иначе 100 МБ (P0). */
export function useUploadLimits(skip: boolean) {
  const formats = useGetUserFileFormatsQuery(undefined, { skip });
  const enabledOptional = useMemo(() => new Set((formats.data?.items ?? [])
    .filter((f) => f.enabled && (OPTIONAL_ACCEPTED as readonly string[]).includes(f.ext?.toLowerCase()))
    .map((f) => f.ext.toLowerCase())), [formats.data]);
  const positive = (n: number | null | undefined) => (typeof n === "number" && n > 0 ? n : undefined);
  const maxBytes = positive(formats.data?.max_bytes) ?? MAX_FILE_BYTES;
  const limitFor = (name: string) => {
    const ext = extOf(name);
    return positive(formats.data?.items.find((f) => f.ext?.toLowerCase() === ext)?.max_bytes) ?? maxBytes;
  };
  // Все включённые сервером расширения (enabled или items[].enabled); пустой ответ или его нет — null
  const serverAccepted = useMemo(() => {
    const data = formats.data;
    const list = (data?.enabled ?? data?.items.filter((f) => f.enabled).map((f) => f.ext) ?? []).map((ext) => ext.toLowerCase());
    return list.length ? list : null;
  }, [formats.data]);
  // Вложения без чтения (JPG, PNG, TXT; project_files.md, §5): хранятся и скачиваются, значения из них не извлекаются
  const storedOnly = useMemo(() => (formats.data?.items ?? []).filter((f) => f.enabled && f.stored_only).map((f) => f.ext.toLowerCase()), [formats.data]);
  // Список ещё не пришёл (первый запрос): выбранные файлы ждут его, а не проверяются по запасному списку
  const loading = !skip && formats.isLoading;
  return { enabledOptional, maxBytes, limitFor, serverAccepted, storedOnly, loading };
}

/** «PDF, DOCX, JPG» — расширения без точки, по одному разу (STEP и STP — оба, как их пишет сервер) */
export const extList = (exts: readonly string[]) => [...new Set(exts.map((ext) => ext.replace(/^\./, "").toUpperCase()))].join(", ");

/** Текст отказа сервера при загрузке: формат, размер, квота, нет прав, проект удалён — по коду.
 *  file_too_large — с лимитом из GET /user-files/formats, а не с числом, зашитым в тексты. */
export const uploadErrorText = (err: UploadError, limit?: number) =>
  err.code === "file_too_large" && limit ? t("Файл больше {size}", { size: formatSize(limit) }) : fileErrorText(err.code, err.message);

let uidSeq = 0;

/** Сколько ждать список форматов, прежде чем проверить файлы по запасному списку */
const FORMATS_WAIT_MS = 15_000;

/** Одновременно уходит не больше трёх файлов на всю вкладку: мелкие не ждут большой, сервер не перегружается
 *  (проверка картинок и текста на сервере — в нескольких подпроцессах, при нехватке мест — 503 files_busy) */
export const MAX_PARALLEL = 3;
let active = 0;
const waiting: (() => void)[] = [];
function takeSlot(): Promise<() => void> {
  const release = () => {
    active -= 1;
    waiting.shift()?.();
  };
  if (active < MAX_PARALLEL) {
    active += 1;
    return Promise.resolve(release);
  }
  return new Promise((resolve) => waiting.push(() => { active += 1; resolve(release); }));
}

/** Очередь загрузки: проверка до отправки, до трёх файлов сразу с процентом, отмена при уходе со страницы.
 *  resolveProject — куда грузить (может создать проект); onUploaded — после каждого принятого сервером файла.
 *  background — загрузка в задачу: очередь в общем хранилище, закрытие карточки её не прерывает. */
export function useFileUploads({ limits, resolveProject, onUploaded, byServerList = false, taskId, background, note, mapError }: {
  /** Загрузка сразу в задачу (project_files.md, §3): файл попадает в проект и прикрепляется к задаче */
  taskId?: string;
  background?: Scope;
  note?: string;
  /** Свой текст отказа (например, 403 в задаче); null — общий */
  mapError?: (err: UploadError) => string | null;
  limits: ReturnType<typeof useUploadLimits>;
  /** Принимать ровно то, что сервер перечислил в GET /user-files/formats (вкладка «Файлы» проекта) */
  byServerList?: boolean;
  resolveProject: () => Promise<string>;
  onUploaded?: (projectId: string) => void;
}) {
  // Файлы, выбранные до ответа GET /user-files/formats, проверяются по свежему списку, когда он придёт
  const latest = useRef(limits);
  const formatWaiters = useRef<(() => void)[]>([]);
  useEffect(() => {
    latest.current = limits;
    if (!limits.loading) formatWaiters.current.splice(0).forEach((done) => done());
  });
  const dispatch = useDispatch();
  const [localUploads, setLocalUploads] = useState<Upload[]>([]);
  const shared = useScopedUploads(background ?? null);
  const uploads = background ? shared : localUploads;
  const bgPid = background?.projectId;
  const bgTid = background?.taskId;
  const setUploads = (fn: (prev: Upload[]) => Upload[]) => (bgPid ? updateScoped({ projectId: bgPid, taskId: bgTid }, fn) : setLocalUploads(fn));
  const [hints, setHints] = useState<Hint[]>([]);
  const aborts = useRef(new Set<() => void>());
  // Ушли со страницы или вкладки — текущая загрузка отменяется, а оставшиеся в очереди файлы не отправляются.
  // Загрузки в задачу (background) идут дальше: их ход виден на вкладке «Файлы» и в карточке задачи.
  const alive = useRef(true);
  const keep = Boolean(bgPid);
  useEffect(() => {
    if (keep) return;
    alive.current = true;
    const set = aborts.current;
    return () => {
      alive.current = false;
      set.forEach((abort) => abort());
    };
  }, [keep]);
  const busy = uploads.some((u) => u.state === "uploading");
  // Свои загрузки (не в хранилище) тоже держат предупреждение при закрытии вкладки браузера
  useEffect(() => (busy && !keep ? holdUnload() : undefined), [busy, keep]);
  const patch = (uid: string, next: Partial<Upload>) => setUploads((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...next } : u)));
  const addFiles = async (list: FileList | File[]) => {
    const files = Array.from(list).map((file) => ({ file, uid: `u${++uidSeq}` }));
    // Список форматов ещё грузится: файлы стоят «В очереди» и ждут его (не дольше FORMATS_WAIT_MS);
    // запрос не удался — проверка по запасному списку, как раньше
    const dropped = new Set<string>();
    if (latest.current.loading && files.length) {
      setUploads((prev) => [...files.map(({ file, uid }) => ({
        uid, name: file.name, size: file.size, loaded: 0, state: "uploading" as const, phase: "queued" as const, note,
        abort: () => { dropped.add(uid); setUploads((p) => p.filter((u) => u.uid !== uid)); },
      })), ...prev]);
      await new Promise<void>((done) => {
        formatWaiters.current.push(done);
        setTimeout(done, FORMATS_WAIT_MS);
      });
      const waited = new Set(files.map((f) => f.uid));
      setUploads((prev) => prev.filter((u) => !waited.has(u.uid)));
      if (!alive.current) return;
    }
    const { enabledOptional, limitFor } = latest.current;
    const serverList = byServerList ? latest.current.serverAccepted : null;
    const accepted: { file: File; uid: string }[] = [];
    for (const { file, uid } of files) {
      if (dropped.has(uid)) continue;
      const check = checkFile(file, limitFor(file.name), enabledOptional, serverList);
      if (check.ok) { accepted.push({ file, uid }); continue; }
      if (check.reason === "closed") { setHints((prev) => [{ uid, name: file.name, cad: check.cad, drawing: check.drawing }, ...prev]); continue; }
      const error = check.reason === "too_big" ? t("Файл больше {size}", { size: formatSize(check.limit) })
        : check.reason === "empty" ? t("Файл пустой")
        : t("Формат {ext} не читается. Подойдут: {list}", { ext: check.ext || "?", list: (serverList ?? acceptedNow(enabledOptional)).join(" ") });
      setUploads((prev) => [{ uid, name: file.name, size: file.size, loaded: 0, state: "error", error, note }, ...prev]);
    }
    if (!accepted.length) return;
    // Отмена файла, который ещё ждёт очереди: он не отправляется
    const cancelled = new Set<string>();
    const dropQueued = (uid: string) => {
      cancelled.add(uid);
      setUploads((prev) => prev.filter((u) => u.uid !== uid));
    };
    setUploads((prev) => [...accepted.map(({ file, uid }) => ({
      uid, name: file.name, size: file.size, loaded: 0, state: "uploading" as const, phase: "queued" as const, note, abort: () => dropQueued(uid),
    })), ...prev]);
    let pid: string;
    try {
      pid = await resolveProject();
    } catch {
      if (alive.current) accepted.forEach(({ uid }) => patch(uid, { state: "error", phase: undefined, error: t("Не удалось создать проект для файлов") }));
      return;
    }
    // До MAX_PARALLEL файлов сразу (общий предел на вкладку), остальные — «В очереди»
    const one = async ({ file, uid }: { file: File; uid: string }) => {
      const release = await takeSlot();
      try {
        if (!alive.current || cancelled.has(uid)) return;
        const handle = uploadUserFile(file, { projectId: pid, taskId }, (loaded, total) => {
          const sent = Math.min(loaded, total);
          patch(uid, { loaded: sent, phase: total > 0 && sent >= total ? "checking" : "sending" });
        });
        aborts.current.add(handle.abort);
        patch(uid, { abort: handle.abort, phase: "sending" });
        try {
          await handle.promise;
          setUploads((prev) => prev.filter((u) => u.uid !== uid));
          dispatch(invalidateUserFiles());
          onUploaded?.(pid);
        } catch (e) {
          const err = e as UploadError;
          if (err.code === "aborted") setUploads((prev) => prev.filter((u) => u.uid !== uid));
          else patch(uid, { state: "error", phase: undefined, error: mapError?.(err) ?? uploadErrorText(err, limitFor(file.name)) });
        } finally {
          aborts.current.delete(handle.abort);
        }
      } finally {
        release();
      }
    };
    await Promise.all(accepted.map(one));
  };
  const hideUpload = (uid: string) => setUploads((prev) => prev.filter((x) => x.uid !== uid));
  const hideHint = (uid: string) => setHints((prev) => prev.filter((x) => x.uid !== uid));
  return { uploads, hints, addFiles, hideUpload, hideHint, busy };
}
