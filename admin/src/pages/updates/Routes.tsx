import { Suspense } from "react";
import { lazyChunk } from "../../../../src/utils/lazyChunk";
import { Route, Routes } from "react-router-dom";
import { Spinner } from "../../components/ui";
import UpdatesList from "./List";

// Карточка и редактор — свои чанки: лента открывается без Markdown/KaTeX редактора
const UpdateCard = lazyChunk(() => import("./Card"));
const UpdateEditor = lazyChunk(() => import("./Editor"));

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
