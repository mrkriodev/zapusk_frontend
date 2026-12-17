import { Suspense } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import type { StudioViewerProps } from "./StudioViewer";

const StudioViewer = lazyChunk(() => import("./StudioViewer"));

/** Окно Студии (STL, 3MF, STEP по облегчённой сетке) — отдельный чанк, грузится при открытии. */
export default function LazyStudioViewer(props: StudioViewerProps) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[70] bg-black/45" />}>
      <StudioViewer {...props} />
    </Suspense>
  );
}
