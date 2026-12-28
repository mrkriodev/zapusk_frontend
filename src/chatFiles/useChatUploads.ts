import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UploadError, uploadUserFile, useGetUserFileFormatsQuery, type UploadTarget } from "../api/repository/UserFilesApi";
import type { ChatUploadResult } from "../types/apiTypes/UserFilesTypes";
import { CLOSED_EXTENSIONS, MAX_FILE_BYTES, acceptedNow, checkFile, readableExts } from "../userFiles/formats";
import { createUUID } from "../utils/uuid";
import { useAuth } from "../auth/authStore";

/** Лимит файла в чате, пока сервер не прислал свой (GET /user-files/formats → max_bytes). Чат грузит в тот же
 *  POST /user-files, что и «Мои файлы», с тем же пределом сервера — запасное значение у них общее */
export const CHAT_MAX_BYTES = MAX_FILE_BYTES;

/** Загрузка, у которой ещё нет сообщения на сервере: прогресс отправки и ошибки до ответа 202 */
export type LocalUpload = {
  uid: string;
  file: File;
  name: string;
  size: number;
  loaded: number;
  /** uploading — байты идут; checking — всё отправлено, ждём ответ (сервер проверяет файл); error — отказ */
  state: "uploading" | "checking" | "error";
  code?: string;
  message?: string;
  target: UploadTarget;
};

type Options = {
  target: UploadTarget;
  /** Сервер умеет файлы из чатов (useChatAttachSupported); иначе — ни одного запроса */
  enabled: boolean;
  /** Загрузка не удалась (сервер не принял или сеть) — после смены состояния */
  onFailed?: (upload: LocalUpload) => void;
  /** Ответ 202: сообщение-вложение уже создано (или файл лежит в «Файлах из чатов», если диалога нет) */
  onUploaded: (result: ChatUploadResult, upload: LocalUpload) => void;
};

/** Скрепка и drag-n-drop: проверка до загрузки, XHR с прогрессом, повтор и отмена. Диалог при этом не блокируется. */
export function useChatUploads({ target, onUploaded, enabled: on, onFailed }: Options) {
  const { token } = useAuth();
  const formats = useGetUserFileFormatsQuery(undefined, { skip: !token || !on }); // без поддержки — ни одного запроса к /user-files
  const enabled = useMemo(() => readableExts(formats.data?.items ?? []), [formats.data]);
  const limit = formats.data?.max_bytes ?? CHAT_MAX_BYTES;
  // В выборе файла — и закрытые форматы САПР: на них покажем, как сохранить в STEP и PDF
  const accept = useMemo(() => [...acceptedNow(enabled), ...CLOSED_EXTENSIONS].join(","), [enabled]);

  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const aborts = useRef(new Map<string, () => void>());
  const done = useRef(onUploaded);
  const failed = useRef(onFailed);
  useEffect(() => { done.current = onUploaded; failed.current = onFailed; }, [onUploaded, onFailed]);
  useEffect(() => () => { for (const abort of aborts.current.values()) abort(); }, []);

  const patch = useCallback((uid: string, next: Partial<LocalUpload>) => {
    setUploads((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...next } : u)));
  }, []);

  const run = useCallback((upload: LocalUpload) => {
    const handle = uploadUserFile(upload.file, upload.target, (loaded, total) => {
      patch(upload.uid, loaded >= total ? { loaded: total, state: "checking" } : { loaded });
    });
    aborts.current.set(upload.uid, handle.abort);
    handle.promise.then((result) => {
      aborts.current.delete(upload.uid);
      setUploads((prev) => prev.filter((u) => u.uid !== upload.uid));
      done.current(result, upload);
    }, (error: unknown) => {
      aborts.current.delete(upload.uid);
      const e = error instanceof UploadError ? error : new UploadError(0, "network", "");
      // 5xx и 429 — временные: показываем «Повторить» независимо от кода в теле ответа
      const code = e.status >= 500 || e.status === 429 ? `http_${e.status}` : e.code;
      patch(upload.uid, { state: "error", code, message: e.message });
      failed.current?.({ ...upload, state: "error", code, message: e.message });
    });
  }, [patch]);

  /** to — другой диалог (новый объект создан прямо перед загрузкой) */
  const start = useCallback((files: File[], to?: UploadTarget) => {
    const created: LocalUpload[] = files.map((file) => {
      const check = checkFile(file, limit, enabled);
      const base = { uid: createUUID(), file, name: file.name, size: file.size, loaded: 0, target: to ?? target };
      return check.ok ? { ...base, state: "uploading" as const } : { ...base, state: "error" as const, code: check.reason };
    });
    setUploads((prev) => [...prev, ...created]);
    for (const upload of created) if (upload.state === "uploading") run(upload);
  }, [enabled, limit, run, target]);

  const retry = useCallback((uid: string) => {
    const upload = uploads.find((u) => u.uid === uid);
    if (!upload) return;
    const next = { ...upload, state: "uploading" as const, loaded: 0, code: undefined, message: undefined };
    patch(uid, next);
    run(next);
  }, [uploads, patch, run]);

  const dismiss = useCallback((uid: string) => {
    aborts.current.get(uid)?.();
    aborts.current.delete(uid);
    setUploads((prev) => prev.filter((u) => u.uid !== uid));
  }, []);

  /** Перенести загрузки диалога from в другой (conversationId: null — объект под файл удалён) */
  const retarget = useCallback((from: string, next: UploadTarget) => {
    setUploads((prev) => prev.map((u) => (u.target.conversationId === from ? { ...u, target: next } : u)));
  }, []);

  /** Пройдёт ли файл проверку до загрузки (размер, формат) — чтобы не создавать объект под заведомо плохой файл */
  const precheck = useCallback((file: File) => checkFile(file, limit, enabled).ok, [enabled, limit]);

  return { uploads, start, retry, dismiss, retarget, precheck, limit, accept };
}
