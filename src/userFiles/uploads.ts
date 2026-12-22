import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { t } from "../i18n/i18n";
import { invalidateUserFiles, uploadUserFile, UploadError, useGetUserFileFormatsQuery } from "../api/repository/UserFilesApi";
import { acceptedNow, checkFile, extOf, MAX_FILE_BYTES, OPTIONAL_ACCEPTED, type CadSystem } from "./formats";
import { formatSize } from "./texts";
import { fileErrorText } from "./fileErrors";

// Очередь загрузки «Моих файлов» и вкладки «Файлы» проекта: лимиты с сервера, проверка до отправки, ход по каждому файлу.

export type Upload = {
  uid: string;
  name: string;
  size: number;
  loaded: number;
  state: "uploading" | "error";
  error?: string;
  abort?: () => void;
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
  return { enabledOptional, maxBytes, limitFor, serverAccepted, storedOnly };
}

/** «PDF, DOCX, JPG» — расширения без точки, по одному разу (STEP и STP — оба, как их пишет сервер) */
export const extList = (exts: readonly string[]) => [...new Set(exts.map((ext) => ext.replace(/^\./, "").toUpperCase()))].join(", ");

/** Текст отказа сервера при загрузке: формат, размер, квота, нет прав, проект удалён — по коду */
export const uploadErrorText = (err: UploadError) => fileErrorText(err.code, err.message);

let uidSeq = 0;

/** Очередь загрузки: проверка до отправки, по одному файлу с процентом, отмена при уходе со страницы.
 *  resolveProject — куда грузить (может создать проект); onUploaded — после каждого принятого сервером файла. */
export function useFileUploads({ limits, resolveProject, onUploaded, byServerList = false, taskId }: {
  /** Загрузка сразу в задачу (project_files.md, §3): файл попадает в проект и прикрепляется к задаче */
  taskId?: string;
  limits: ReturnType<typeof useUploadLimits>;
  /** Принимать ровно то, что сервер перечислил в GET /user-files/formats (вкладка «Файлы» проекта) */
  byServerList?: boolean;
  resolveProject: () => Promise<string>;
  onUploaded?: (projectId: string) => void;
}) {
  const { enabledOptional, limitFor } = limits;
  const serverList = byServerList ? limits.serverAccepted : null;
  const dispatch = useDispatch();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
  const aborts = useRef(new Set<() => void>());
  // Ушли со страницы или вкладки — текущая загрузка отменяется, а оставшиеся в очереди файлы не отправляются
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const set = aborts.current;
    return () => {
      alive.current = false;
      set.forEach((abort) => abort());
    };
  }, []);
  const patch = (uid: string, next: Partial<Upload>) => setUploads((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...next } : u)));
  const addFiles = async (list: FileList | File[]) => {
    const accepted: { file: File; uid: string }[] = [];
    for (const file of Array.from(list)) {
      const uid = `u${++uidSeq}`;
      const check = checkFile(file, limitFor(file.name), enabledOptional, serverList);
      if (check.ok) { accepted.push({ file, uid }); continue; }
      if (check.reason === "closed") { setHints((prev) => [{ uid, name: file.name, cad: check.cad, drawing: check.drawing }, ...prev]); continue; }
      const error = check.reason === "too_big" ? t("Файл больше {size}", { size: formatSize(check.limit) })
        : check.reason === "empty" ? t("Файл пустой")
        : t("Формат {ext} не читается. Подойдут: {list}", { ext: check.ext || "?", list: (serverList ?? acceptedNow(enabledOptional)).join(" ") });
      setUploads((prev) => [{ uid, name: file.name, size: file.size, loaded: 0, state: "error", error }, ...prev]);
    }
    if (!accepted.length) return;
    setUploads((prev) => [...accepted.map(({ file, uid }) => ({ uid, name: file.name, size: file.size, loaded: 0, state: "uploading" as const })), ...prev]);
    let pid: string;
    try {
      pid = await resolveProject();
    } catch {
      if (alive.current) accepted.forEach(({ uid }) => patch(uid, { state: "error", error: t("Не удалось создать проект для файлов") }));
      return;
    }
    // По одному: большие файлы не делят канал, прогресс понятнее
    for (const { file, uid } of accepted) {
      if (!alive.current) return;
      const handle = uploadUserFile(file, { projectId: pid, taskId }, (loaded, total) => patch(uid, { loaded: Math.min(loaded, total) }));
      aborts.current.add(handle.abort);
      patch(uid, { abort: handle.abort });
      try {
        await handle.promise;
        setUploads((prev) => prev.filter((u) => u.uid !== uid));
        dispatch(invalidateUserFiles());
        onUploaded?.(pid);
      } catch (e) {
        const err = e as UploadError;
        if (err.code === "aborted") setUploads((prev) => prev.filter((u) => u.uid !== uid));
        else patch(uid, { state: "error", error: uploadErrorText(err) });
      } finally {
        aborts.current.delete(handle.abort);
      }
      if (!alive.current) return;
    }
  };
  const hideUpload = (uid: string) => setUploads((prev) => prev.filter((x) => x.uid !== uid));
  const hideHint = (uid: string) => setHints((prev) => prev.filter((x) => x.uid !== uid));
  return { uploads, hints, addFiles, hideUpload, hideHint, busy: uploads.some((u) => u.state === "uploading") };
}
