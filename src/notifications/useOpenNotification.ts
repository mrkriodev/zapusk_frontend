import { useCallback, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import type { ThunkDispatch, UnknownAction } from "@reduxjs/toolkit";
import { useMarkNotificationReadMutation } from "../api/repository/NotificationsApi";
import { conversationApi } from "../api/repository/ConversationsApi";
import { userFilesApi } from "../api/repository/UserFilesApi";
import { projectTasksApi } from "../api/repository/ProjectTasksApi";
import type { AppNotification } from "../types/apiTypes/NotificationTypes";
import { targetOf, type TargetCheck } from "./meta";
import { broadcastNotificationsChanged } from "./sync";

type Dispatch = ThunkDispatch<unknown, unknown, UnknownAction>;
const gone = (status: unknown) => status === 404 || status === 403 || status === 410;

/** Объект ещё доступен? При сетевой ошибке считаем, что да: страница покажет свою ошибку */
async function available(dispatch: Dispatch, check: TargetCheck): Promise<boolean> {
  if (check.kind === "conversation") {
    const res = await dispatch(conversationApi.endpoints.getConservationById.initiate(check.id, { subscribe: false }));
    return !(res.error && gone((res.error as { status?: unknown }).status));
  }
  if (check.kind === "task") {
    const res = await dispatch(projectTasksApi.endpoints.getTask.initiate({ projectId: check.project, taskId: check.task }, { subscribe: false, forceRefetch: true }));
    return !(res.error && gone((res.error as { status?: unknown }).status));
  }
  // GET /user-files/{id}: 404/403/410 — файла нет; 405 — сервер без ручки, тогда ищем в списке проекта
  const one = await dispatch(userFilesApi.endpoints.getUserFile.initiate(check.file, { subscribe: false, forceRefetch: true }));
  const status = (one.error as { status?: unknown } | undefined)?.status;
  if (!one.error) return true;
  if (status !== 405) return !gone(status);
  const res = await dispatch(userFilesApi.endpoints.getUserFiles.initiate(check.project, { subscribe: false, forceRefetch: true }));
  if (res.error) return !gone((res.error as { status?: unknown }).status);
  return (res.data?.items ?? []).some((f) => f.id === check.file);
}

/**
 * Переход по уведомлению (ТЗ 12.12): отметить прочитанным и открыть ссылку.
 * Диалог, файл или задача могли пропасть — тогда переход не делаем, а под строкой пишем «Объект недоступен» (контракт T157).
 */
export function useOpenNotification(after?: () => void) {
  const navigate = useNavigate();
  const dispatch = useDispatch<Dispatch>();
  const [markRead] = useMarkNotificationReadMutation();
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);

  const open = useCallback(async (n: AppNotification) => {
    const target = targetOf(n);
    if (!target) return;
    if (!n.read_at) {
      void markRead(n.id).unwrap().then(() => broadcastNotificationsChanged("read")).catch(() => undefined);
    }
    setUnavailable(null);
    if (target.check) {
      setChecking(n.id);
      const ok = await available(dispatch, target.check);
      setChecking(null);
      if (!ok) {
        setUnavailable(n.id);
        return;
      }
    }
    after?.();
    if (target.external) window.open(target.to, "_blank", "noopener,noreferrer");
    else navigate(target.to);
  }, [markRead, navigate, after, dispatch]);

  return { open, unavailable, checking };
}
