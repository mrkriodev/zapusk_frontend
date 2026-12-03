import { useCallback } from "react";
import StudioPreview from "../../../src/studio/StudioPreview";
import { apiBlob } from "../api";

/**
 * 3D-просмотр STL в админке — общий компонент Студии (src/studio/StudioPreview): встроенный просмотр
 * и «Открыть в Студии» с инструментами. Файл загружается с админ-токеном (Bearer) как blob.
 */
export default function StlPreview({ path, label, compact }: { path: string; label: string; compact?: boolean }) {
  const load = useCallback(() => apiBlob(path).then(({ blob }) => blob.arrayBuffer()), [path]);
  return <StudioPreview load={load} sourceKey={path} label={label} title={label} compact={compact} />;
}
