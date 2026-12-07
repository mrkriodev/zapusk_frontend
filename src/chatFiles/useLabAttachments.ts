import { useCallback, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { skipToken } from "@reduxjs/toolkit/query";
import { userFilesApi, useGetConversationAttachmentsQuery } from "../api/repository/UserFilesApi";
import { useAuth } from "../auth/authStore";
import type { AppDispatch } from "../store/store";
import type { ConversationAttachment } from "../types/apiTypes/UserFilesTypes";
import { useChatAttachSupported } from "./support";
import { phaseOf, type AttachPhase } from "./progress";
import { useChatUploads } from "./useChatUploads";

/** Опрос вложений, пока что-то в очереди или читается */
export const ATTACH_POLL_MS = 2000;

type Options = {
  conversationId: string | null;
  /** Нет открытого объекта — создать его под файл и вернуть id */
  ensureConversation: (title: string) => Promise<string | null>;
  /** Ответ 202: сервер добавил сообщение-вложение и ответ «Читаю файл…» — перечитать диалог */
  onMessages: (conversationId: string) => void;
  /** Объект создан под файл, а ни один файл не принят — удалить его, чтобы не оставалось пустых объектов */
  discardConversation: (conversationId: string) => Promise<void>;
};

export type LabAttachmentView = { phase: AttachPhase; fileId: string; projectId: string; ext: string; item: ConversationAttachment };

/** Вложения диалога Лаборатории (T184): загрузка с прогрессом, статусы чтения по сообщениям, опрос раз в 2 с */
export function useLabAttachments({ conversationId, ensureConversation, onMessages, discardConversation }: Options) {
  const dispatch = useDispatch<AppDispatch>();
  const { token } = useAuth();
  const supported = useChatAttachSupported();
  const on = supported && Boolean(token);
  // Интервал опроса зависит от ответа того же запроса: флаг «что-то читается» храним в состоянии
  const [reading, setReading] = useState(false);
  const list = useGetConversationAttachmentsQuery(on && conversationId ? conversationId : skipToken,
    { pollingInterval: reading ? ATTACH_POLL_MS : 0, skipPollingIfUnfocused: false });
  const items = useMemo(() => (list.currentData?.conversation_id === conversationId ? list.currentData?.items ?? [] : []), [list.currentData, conversationId]);
  const nowReading = items.some((item) => item.progress.stage === "queued" || item.progress.stage === "reading");
  if (nowReading !== reading) setReading(nowReading);

  // Объекты, созданные под файл: сколько загрузок ещё идёт и принят ли хоть один файл
  const fresh = useRef(new Map<string, { pending: number; ok: boolean }>());
  const settle = (cid: string | null | undefined, ok: boolean) => {
    const entry = cid ? fresh.current.get(cid) : undefined;
    if (!cid || !entry) return false;
    entry.pending -= 1;
    entry.ok ||= ok;
    if (entry.pending > 0) return false;
    fresh.current.delete(cid);
    return !entry.ok;  // все загрузки не удались — объект сирота
  };
  const uploads = useChatUploads({
    target: { conversationId },
    enabled: supported,
    onFailed: (upload) => {
      const cid = upload.target.conversationId;
      if (!cid || !settle(cid, false)) return;
      uploads.retarget(cid, { conversationId: null });  // ошибки остаются видны, «Повторить» создаст объект заново
      void discardConversation(cid);
    },
    onUploaded: (result, upload) => {
      const cid = result.attachment?.conversation_id ?? upload.target.conversationId;
      settle(upload.target.conversationId, true);
      if (!cid) return;
      dispatch(userFilesApi.util.invalidateTags([{ type: "UserFiles", id: `attachments-${cid}` }, { type: "UserFiles", id: "list" }]));
      onMessages(cid);
    },
  });

  const { start, precheck, dismiss, retry } = uploads;
  const onFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const good = files.filter(precheck).length;
    // Ни один файл не пройдёт проверку — объект не создаём, ошибки видны на пустом экране
    if (!conversationId && !good) { start(files, { conversationId: null }); return; }
    const cid = conversationId ?? await ensureConversation(files[0].name);
    if (!cid) return;
    if (!conversationId) fresh.current.set(cid, { pending: good, ok: false });
    start(files, { conversationId: cid });
  }, [conversationId, ensureConversation, start, precheck]);

  /** «Повторить» у загрузки без объекта (объект под файл удалён) — заново через onFiles: объект создастся снова */
  const retryUpload = useCallback((uid: string) => {
    const upload = uploads.uploads.find((u) => u.uid === uid);
    if (upload && !upload.target.conversationId) {
      dismiss(uid);
      void onFiles([upload.file]);
      return;
    }
    retry(uid);
  }, [uploads.uploads, dismiss, retry, onFiles]);

  const byMessage = useMemo(() => {
    const map = new Map<string, LabAttachmentView>();
    for (const item of items) {
      const view = { phase: phaseOf(item.file.id, item.progress, item.summary.error_code ?? item.file.error_code), fileId: item.file.id,
        projectId: item.file.project_id, ext: item.file.ext, item };
      if (item.message_id) map.set(item.message_id, view);
      map.set(`file:${item.file.id}`, view);
    }
    return map;
  }, [items]);

  const viewFor = useCallback((messageId: string, fileId?: string) => byMessage.get(messageId) ?? (fileId ? byMessage.get(`file:${fileId}`) : undefined), [byMessage]);

  return { ...uploads, retry: retryUpload, onFiles, viewFor, enabled: supported, localFor: (cid: string | null) => uploads.uploads.filter((u) => u.target.conversationId === cid) };
}

