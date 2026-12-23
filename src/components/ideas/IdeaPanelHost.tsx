import { Suspense, useEffect } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { useAuth } from "../../auth/authStore";
import { peekIntent } from "../../auth/guard";
import { ideasUi, useIdeasUi } from "./ideasUi";

// Панель «Лампочки» — ленивый чанк: грузится по первому открытию
const IdeaPanel = lazyChunk(() => import("./IdeaPanel"));

export default function IdeaPanelHost() {
  const { panelOpen } = useIdeasUi();
  const { token } = useAuth();
  // Черновик при выходе и смене пользователя стирается в ideasUi (onAccountChange): там это не зависит от того,
  // смонтирован ли Host на текущей странице
  // T180: после входа снова открываем панель с начатой идеей
  useEffect(() => {
    if (token && peekIntent("idea")) ideasUi.open();
  }, [token]);
  return panelOpen ? <Suspense fallback={null}><IdeaPanel /></Suspense> : null;
}
