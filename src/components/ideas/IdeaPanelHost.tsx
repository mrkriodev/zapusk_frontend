import { Suspense, useEffect, useRef } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { useAuth } from "../../auth/authStore";
import { peekIntent } from "../../auth/guard";
import { ideaDraft, ideasUi, useIdeasUi } from "./ideasUi";

// Панель «Лампочки» — ленивый чанк: грузится по первому открытию
const IdeaPanel = lazyChunk(() => import("./IdeaPanel"));

export default function IdeaPanelHost() {
  const { panelOpen } = useIdeasUi();
  const { token, user } = useAuth();
  const userId = user?.id ?? null;
  // Выход (кнопкой или по 401) и вход другим пользователем: черновик прежнего вместе с файлом стирается.
  // Окно аккаунта закрывается; окно гостя при входе остаётся — его идея продолжится после входа (T180)
  const prevUser = useRef(userId);
  useEffect(() => {
    const prev = prevUser.current;
    prevUser.current = userId;
    if (prev === userId) return;
    ideaDraft.clear();
    if (prev !== null) ideasUi.close();
  }, [userId]);
  // T180: после входа снова открываем панель с начатой идеей
  useEffect(() => {
    if (token && peekIntent("idea")) ideasUi.open();
  }, [token]);
  return panelOpen ? <Suspense fallback={null}><IdeaPanel /></Suspense> : null;
}
