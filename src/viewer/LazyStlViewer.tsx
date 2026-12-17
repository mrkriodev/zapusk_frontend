import { Suspense } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import type { StlViewerProps } from "./StlViewerModal";

const StlViewerModal = lazyChunk(() => import("./StlViewerModal"));

/** Окно просмотра STL загружается отдельным файлом, только когда его открывают. */
export default function LazyStlViewer(props: StlViewerProps) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[70] bg-black/45" />}>
      <StlViewerModal {...props} />
    </Suspense>
  );
}
