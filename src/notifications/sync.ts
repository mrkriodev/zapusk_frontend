import { useEffect, useState } from "react";
import { baseApi } from "../api/baseApi";
import { useDispatch } from "react-redux";

// Синхронизация между вкладками (ТЗ 12.12: «Прочитать все» обнуляет счётчик на всех вкладках).
// BroadcastChannel, где он есть; иначе событие storage. Получатель просто сверяется с сервером.

const CHANNEL = "zapusk.notifications";
const STORAGE_KEY = "zapusk.notifications.changed";

let channel: BroadcastChannel | null = null;
const getChannel = () => {
  if (channel || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL);
  return channel;
};

/** Сообщить другим вкладкам, что уведомления изменились (прочитаны, удалены) */
export function broadcastNotificationsChanged(reason: "read-all" | "read" | "delete") {
  const ch = getChannel();
  if (ch) ch.postMessage({ reason, at: Date.now() });
  else {
    try {
      localStorage.setItem(STORAGE_KEY, `${reason}:${Date.now()}`);
    } catch {
      /* приватный режим — синхронизация по опросу */
    }
  }
}

/** Подписка вкладки на изменения из других вкладок; ставится один раз в значке */
export function useNotificationsSync(enabled: boolean) {
  const dispatch = useDispatch();
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => dispatch(baseApi.util.invalidateTags(["Notifications"]));
    const ch = getChannel();
    const onMessage = () => refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) refresh(); };
    ch?.addEventListener("message", onMessage);
    window.addEventListener("storage", onStorage);
    return () => {
      ch?.removeEventListener("message", onMessage);
      window.removeEventListener("storage", onStorage);
    };
  }, [enabled, dispatch]);
}

/** Вкладка видна: опрос идёт только в активной вкладке */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return visible;
}
