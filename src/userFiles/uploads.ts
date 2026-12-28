import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { getLang, t } from "../i18n/i18n";
import { invalidateUserFiles, uploadUserFile, UploadError, useGetUserFileFormatsQuery, userFilesApi } from "../api/repository/UserFilesApi";
import type { AppDispatch } from "../store/store";
import type { DuplicateRef, UserFileFormats } from "../types/apiTypes/UserFilesTypes";
import { acceptedNow, checkFile, extOf, isScanImage, isTiff, MAX_FILE_BYTES, OPTIONAL_ACCEPTED, readableExts, type CadSystem } from "./formats";
import { formatSize } from "./texts";
import { fileErrorText } from "./fileErrors";
import { holdUnload, updateScoped, useScopedUploads, type Scope } from "./uploadStore";

// Очередь загрузки «Моих файлов» и вкладки «Файлы» проекта: лимиты с сервера, проверка до отправки, ход по каждому файлу.

export type Upload = {
  uid: string;
  name: string;
  size: number;
  loaded: number;
  /** duplicate — 409 duplicate_file: такой файл уже есть в проекте, ждём «Открыть» или «Сохранить копию» */
  state: "uploading" | "error" | "duplicate";
  /** Ход загрузки: ждёт места в очереди, передаётся, все байты ушли и сервер проверяет файл */
  phase?: "queued" | "sending" | "checking";
  error?: string;
  abort?: () => void;
  /** Найденный файл (409 duplicate_file) и повтор загрузки с allow_duplicate=1 */
  duplicate?: DuplicateRef;
  saveCopy?: () => void;
  /** «В задачу #3» — у загрузок в задачу на вкладке «Файлы» */
  note?: string;
};
export type Hint = { uid: string; name: string; cad: CadSystem; drawing: boolean };

/** T177: форматы и лимиты, которые сервер принимает сейчас. CDW/SPW/DXF/DWG — только если сервер их включил;
 *  лимит файла — max_bytes формата, иначе общий max_bytes, иначе 100 МБ (P0). Нет ответа — запасные значения. */
function limitsFrom(data: UserFileFormats | undefined) {
  const items = data?.items ?? [];
  const enabledOptional = new Set([...readableExts(items)].filter((ext) => (OPTIONAL_ACCEPTED as readonly string[]).includes(ext)));
  // Картинки, которые сервер умеет читать как чертёж, и пределы страниц TIFF: сколько принимает и сколько первых распознаёт
  const scans = new Set([...enabledOptional].filter(isScanImage));
  const tiff = items.find((f) => f.scan === true && isTiff(f.ext?.toLowerCase()));
  const tiffPages = { accept: tiff?.accept_max_pages ?? null, read: tiff?.ocr_max_pages ?? null };
  const positive = (n: number | null | undefined) => (typeof n === "number" && n > 0 ? n : undefined);
  const maxBytes = positive(data?.max_bytes) ?? MAX_FILE_BYTES;
  const limitFor = (name: string) => {
    const ext = extOf(name);
    return positive(items.find((f) => f.ext?.toLowerCase() === ext)?.max_bytes) ?? maxBytes;
  };
  // Все включённые сервером расширения (enabled или items[].enabled); пустой ответ или его нет — null
  const list = (data?.enabled ?? items.filter((f) => f.enabled).map((f) => f.ext)).map((ext) => ext.toLowerCase());
  const serverAccepted = list.length ? list : null;
  // Вложения без чтения (JPG, PNG, TXT; project_files.md, §5): хранятся и скачиваются, значения из них не извлекаются
  // Картинку, которую сервер умеет читать, можно сохранить и вложением — только если он сам это сообщил; TIFF только читается
  const attachable = new Set(items.filter((f) => f.enabled && f.scan && f.attachment_allowed === true && !isTiff(f.ext.toLowerCase())).map((f) => f.ext.toLowerCase()));
  const storedOnly = items.filter((f) => f.enabled && (f.stored_only || attachable.has(f.ext.toLowerCase()))).map((f) => f.ext.toLowerCase());
  return { enabledOptional, maxBytes, limitFor, serverAccepted, storedOnly, scans, attachable, tiffPages };
}

export function useUploadLimits(skip: boolean) {
  const formats = useGetUserFileFormatsQuery(undefined, { skip });
  const limits = useMemo(() => limitsFrom(formats.data), [formats.data]);
  // Список ещё не пришёл (первый запрос): выбранные файлы ждут его, а не проверяются по запасному списку
  const loading = !skip && formats.isLoading;
  return { ...limits, loading };
}

/** Сколько ждать список форматов, прежде чем проверить файлы по запасному списку */
const FORMATS_WAIT_MS = 15_000;

/** Лимиты по ответу GET /user-files/formats, когда он придёт — через store, не через компонент: карточку задачи могут
 *  закрыть, а её загрузки идут дальше. Ошибка или нет ответа FORMATS_WAIT_MS — запасные значения, как раньше. */
async function limitsWhenReady(dispatch: AppDispatch) {
  const sub = dispatch(userFilesApi.endpoints.getUserFileFormats.initiate(undefined));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([sub, new Promise<null>((done) => { timer = setTimeout(() => done(null), FORMATS_WAIT_MS); })]);
    return limitsFrom(res?.data);
  } finally {
    clearTimeout(timer);
    sub.unsubscribe();
  }
}

/** «PDF, DOCX, JPG» — расширения без точки, по одному разу (STEP и STP — оба, как их пишет сервер) */
export const extList = (exts: readonly string[]) => [...new Set(exts.map((ext) => ext.replace(/^\./, "").toUpperCase()))].join(", ");

const SCAN_REJECTS = new Set(["image_too_large", "image_unreadable", "tiff_unsupported", "tiff_pages_too_many"]);

/** Текст отказа сервера при загрузке: формат, размер, квота, нет прав, проект удалён — по коду.
 *  file_too_large — с лимитом из GET /user-files/formats, а не с числом, зашитым в тексты. */
export const uploadErrorText = (err: UploadError, limit?: number, name = "") =>
  // .dat бывает чем угодно: читается только модель Nastran
  err.code === "signature_mismatch" && extOf(name) === ".dat" ? t("В файле .dat не узнаётся модель Nastran") :
  // Картинки: сервер пишет, какой именно предел превышен (пиксели, страницы, вид сжатия)
  isScanImage(extOf(name)) && SCAN_REJECTS.has(err.code) && err.message && getLang() === "ru" ? err.message :
  err.code === "file_too_large" && limit ? t("Файл больше {size}", { size: formatSize(limit) }) : fileErrorText(err.code, err.message);

let uidSeq = 0;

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
export function useFileUploads({ limits, resolveProject, onUploaded, byServerList = false, imagesAsAttachment = byServerList, taskId, background, note, mapError }: {
  /** Загрузка сразу в задачу (project_files.md, §3): файл попадает в проект и прикрепляется к задаче */
  taskId?: string;
  background?: Scope;
  note?: string;
  /** Свой текст отказа (например, 403 в задаче); null — общий */
  mapError?: (err: UploadError) => string | null;
  limits: ReturnType<typeof useUploadLimits>;
  /** Принимать ровно то, что сервер перечислил в GET /user-files/formats (вкладка «Файлы» проекта) */
  byServerList?: boolean;
  /** Картинки сохранить без чтения («просто фото»): в файлах проекта и задач — всегда, в «Моих файлах» — по выбору */
  imagesAsAttachment?: boolean;
  resolveProject: () => Promise<string>;
  onUploaded?: (projectId: string) => void;
}) {
  const dispatch = useDispatch<AppDispatch>();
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
    // Отмена файла, который ещё ждёт (списка форматов или места в очереди): он не отправляется
    const cancelled = new Set<string>();
    const dropQueued = (uid: string) => {
      cancelled.add(uid);
      setUploads((prev) => prev.filter((u) => u.uid !== uid));
    };
    const queuedRow = ({ file, uid }: { file: File; uid: string }): Upload => ({
      uid, name: file.name, size: file.size, loaded: 0, state: "uploading", phase: "queued", note, abort: () => dropQueued(uid),
    });
    // Список форматов ещё грузится: файлы стоят «В очереди» и ждут его; строки потом меняются на месте (фокус не теряется)
    let current: Omit<typeof limits, "loading"> = limits;
    const waited = limits.loading && files.length > 0;
    if (waited) {
      setUploads((prev) => [...files.map(queuedRow), ...prev]);
      current = await limitsWhenReady(dispatch);
      if (!alive.current) return;
    }
    const { enabledOptional, limitFor, attachable } = current;
    const serverList = byServerList ? current.serverAccepted : null;
    const accepted: { file: File; uid: string }[] = [];
    for (const { file, uid } of files) {
      if (cancelled.has(uid)) continue;
      const check = checkFile(file, limitFor(file.name), enabledOptional, serverList);
      // Вложением TIFF сервер не хранит: «просто фото» для него невозможно
      const tiffAsPhoto = check.ok && imagesAsAttachment && !byServerList && isTiff(extOf(file.name));
      if (check.ok && !tiffAsPhoto) { accepted.push({ file, uid }); continue; }
      if (!check.ok && check.reason === "closed") {
        if (waited) setUploads((prev) => prev.filter((u) => u.uid !== uid));
        setHints((prev) => [{ uid, name: file.name, cad: check.cad, drawing: check.drawing }, ...prev]);
        continue;
      }
      const error = check.ok ? t("TIFF можно только прочитать как чертёж. Для фото пришлите JPG или PNG")
        : check.reason === "too_big" ? t("Файл больше {size}", { size: formatSize(check.limit) })
        : check.reason === "empty" ? t("Файл пустой")
        : isTiff(check.ext) ? ((serverList ?? []).includes(".png") ? t("TIFF пока не принимается: пришлите PDF или PNG") : t("TIFF пока не принимается: пришлите PDF"))
        : t("Формат {ext} не читается. Подойдут: {list}", { ext: check.ext || "?", list: (serverList ?? acceptedNow(enabledOptional)).join(" ") });
      if (waited) patch(uid, { state: "error", phase: undefined, error, abort: undefined });
      else setUploads((prev) => [{ uid, name: file.name, size: file.size, loaded: 0, state: "error", error, note }, ...prev]);
    }
    if (!accepted.length) return;
    if (!waited) setUploads((prev) => [...accepted.map(queuedRow), ...prev]);
    let pid: string;
    try {
      pid = await resolveProject();
    } catch {
      if (alive.current) accepted.forEach(({ uid }) => patch(uid, { state: "error", phase: undefined, error: t("Не удалось создать проект для файлов") }));
      return;
    }
    // До MAX_PARALLEL файлов сразу (общий предел на вкладку), остальные — «В очереди»
    const one = async ({ file, uid }: { file: File; uid: string }, allowDuplicate = false) => {
      const release = await takeSlot();
      try {
        if (!alive.current || cancelled.has(uid)) return;
        const handle = uploadUserFile(file, { projectId: pid, taskId, asAttachment: imagesAsAttachment && attachable.has(extOf(file.name)) }, (loaded, total) => {
          const sent = Math.min(loaded, total);
          patch(uid, { loaded: sent, phase: total > 0 && sent >= total ? "checking" : "sending" });
        }, null, allowDuplicate);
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
          // Дубль (project_files.md, §3, USER_FILES_DEDUP): файл не сохранён — спрашиваем, открыть найденный или сохранить копию
          else if (err.code === "duplicate_file" && err.duplicate && !allowDuplicate) {
            const saveCopy = () => {
              patch(uid, { state: "uploading", phase: "queued", loaded: 0, duplicate: undefined, saveCopy: undefined, error: undefined, abort: () => dropQueued(uid) });
              void one({ file, uid }, true);
            };
            patch(uid, { state: "duplicate", phase: undefined, abort: undefined, duplicate: err.duplicate, error: err.message, saveCopy });
          } else patch(uid, { state: "error", phase: undefined, error: mapError?.(err) ?? uploadErrorText(err, limitFor(file.name), file.name) });
        } finally {
          aborts.current.delete(handle.abort);
        }
      } finally {
        release();
      }
    };
    await Promise.all(accepted.map((item) => one(item)));
  };
  const hideUpload = (uid: string) => setUploads((prev) => prev.filter((x) => x.uid !== uid));
  const hideHint = (uid: string) => setHints((prev) => prev.filter((x) => x.uid !== uid));
  return { uploads, hints, addFiles, hideUpload, hideHint, busy };
}
