import { Suspense } from "react";
import { lazyChunk } from "../../../../src/utils/lazyChunk";
import { Route, Routes } from "react-router-dom";
import { Spinner } from "../../components/ui";
import UpdatesList from "./List";

// Карточка и редактор — свои чанки: лента открывается без Markdown/KaTeX редактора
const UpdateCard = lazyChunk(() => import("./Card"));
const UpdateEditor = lazyChunk(() => import("./Editor"));
// Вкладка «ТЗ»: текст, история ревизий, сравнение — отдельные чанки
const SpecView = lazyChunk(() => import("./spec/SpecView"));
const SpecHistory = lazyChunk(() => import("./spec/SpecHistory"));
const SpecDiff = lazyChunk(() => import("./spec/SpecDiff"));

/** /updates, /updates/new, /updates/:id, /updates/:id/edit; /updates/spec, /updates/spec/history, /updates/spec/diff */
export default function UpdatesRoutes() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route index element={<UpdatesList />} />
        <Route path="new" element={<UpdateEditor />} />
        <Route path="spec" element={<SpecView />} />
        <Route path="spec/history" element={<SpecHistory />} />
        <Route path="spec/diff" element={<SpecDiff />} />
        <Route path=":id" element={<UpdateCard />} />
        <Route path=":id/edit" element={<UpdateEditor />} />
      </Routes>
    </Suspense>
  );
}
