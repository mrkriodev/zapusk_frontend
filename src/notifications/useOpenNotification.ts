import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useMarkNotificationReadMutation } from "../api/repository/NotificationsApi";
import type { AppNotification } from "../types/apiTypes/NotificationTypes";
import { targetOf } from "./meta";
import { broadcastNotificationsChanged } from "./sync";

/** Переход по уведомлению: отметить прочитанным и открыть ссылку (ТЗ 12.12) */
export function useOpenNotification(after?: () => void) {
  const navigate = useNavigate();
  const [markRead] = useMarkNotificationReadMutation();
  return useCallback((n: AppNotification) => {
    if (!n.read_at) {
      void markRead(n.id).unwrap().then(() => broadcastNotificationsChanged("read")).catch(() => undefined);
    }
    after?.();
    const target = targetOf(n);
    if (!target) return;
    if (target.external) window.open(target.to, "_blank", "noopener,noreferrer");
    else navigate(target.to);
  }, [markRead, navigate, after]);
}

