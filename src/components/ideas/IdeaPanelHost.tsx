import { lazy, Suspense, useEffect } from "react";
import { useAuth } from "../../auth/authStore";
import { peekIntent } from "../../auth/guard";
import { ideasUi, useIdeasUi } from "./ideasUi";

// Панель «Лампочки» — ленивый чанк: грузится по первому открытию
const IdeaPanel = lazy(() => import("./IdeaPanel"));

export default function IdeaPanelHost() {
  const { panelOpen } = useIdeasUi();
  const { token } = useAuth();
  // T180: после входа снова открываем панель с начатой идеей
  useEffect(() => {
    if (token && peekIntent("idea")) ideasUi.open();
  }, [token]);
  return panelOpen ? <Suspense fallback={null}><IdeaPanel /></Suspense> : null;
}
