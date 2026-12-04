import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { Spinner } from "../../components/ui";
import UpdatesList from "./List";

// Карточка и редактор — свои чанки: лента открывается без Markdown/KaTeX редактора
const UpdateCard = lazy(() => import("./Card"));
const UpdateEditor = lazy(() => import("./Editor"));

/** /updates, /updates/new, /updates/:id, /updates/:id/edit */
export default function UpdatesRoutes() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route index element={<UpdatesList />} />
        <Route path="new" element={<UpdateEditor />} />
        <Route path=":id" element={<UpdateCard />} />
        <Route path=":id/edit" element={<UpdateEditor />} />
      </Routes>
    </Suspense>
  );
}
