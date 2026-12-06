import { useCallback, useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import { skipToken } from "@reduxjs/toolkit/query";
import { userFilesApi, useGetConversationAttachmentsQuery } from "../api/repository/UserFilesApi";
import { useAuth } from "../auth/authStore";
import type { AppDispatch } from "../store/store";
import type { ConversationAttachment } from "../types/apiTypes/UserFilesTypes";
import { USER_FILES_ENABLED } from "../userFiles/formats";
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
};

export type LabAttachmentView = { phase: AttachPhase; fileId: string; projectId: string; ext: string; item: ConversationAttachment };

/** Вложения диалога Лаборатории (T184): загрузка с прогрессом, статусы чтения по сообщениям, опрос раз в 2 с */
export function useLabAttachments({ conversationId, ensureConversation, onMessages }: Options) {
  const dispatch = useDispatch<AppDispatch>();
  const { token } = useAuth();
  const on = USER_FILES_ENABLED && Boolean(token);
  // Интервал опроса зависит от ответа того же запроса: флаг «что-то читается» храним в состоянии
  const [reading, setReading] = useState(false);
  const list = useGetConversationAttachmentsQuery(on && conversationId ? conversationId : skipToken,
    { pollingInterval: reading ? ATTACH_POLL_MS : 0, skipPollingIfUnfocused: false });
  const items = useMemo(() => (list.currentData?.conversation_id === conversationId ? list.currentData?.items ?? [] : []), [list.currentData, conversationId]);
  const nowReading = items.some((item) => item.progress.stage === "queued" || item.progress.stage === "reading");
  if (nowReading !== reading) setReading(nowReading);

  const uploads = useChatUploads({
    target: { conversationId },
    onUploaded: (result, upload) => {
      const cid = result.attachment?.conversation_id ?? upload.target.conversationId;
      if (!cid) return;
      dispatch(userFilesApi.util.invalidateTags([{ type: "UserFiles", id: `attachments-${cid}` }, { type: "UserFiles", id: "list" }]));
      onMessages(cid);
    },
  });

  const { start } = uploads;
  const onFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const cid = conversationId ?? await ensureConversation(files[0].name);
    if (!cid) return;
    start(files, { conversationId: cid });
  }, [conversationId, ensureConversation, start]);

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

  return { ...uploads, onFiles, viewFor, enabled: USER_FILES_ENABLED, localFor: (cid: string | null) => uploads.uploads.filter((u) => u.target.conversationId === cid) };
}

