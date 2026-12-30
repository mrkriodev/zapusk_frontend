import { Box, Hourglass } from "lucide-react";
import { Link } from "react-router-dom";
import { PREVIEW_HINT, usePreview, useSeen } from "../objectPreview";
import type { ConversationPreview } from "../types";

/**
 * Превью объекта или сборки 48×48 слева от названия. Место занято сразу (строка не прыгает при загрузке).
 * Ведёт в карточку, как вся строка; для экранного диктора скрыто — рядом ссылка с названием.
 * Значки — цвет ink-2 без прозрачности: контраст с фоном panel не ниже 3:1 в обеих темах (проверяет e2e).
 */
export default function ObjectThumb({ to, preview, none }: { to: string; preview: ConversationPreview | null | undefined; none?: string }) {
  const [ref, seen] = useSeen<HTMLAnchorElement>();
  const { state, src } = usePreview(preview, seen);
  const hint = (state === "none" && none) || PREVIEW_HINT[state];
  return (
    <Link
      ref={ref}
      to={to}
      onClick={(e) => e.stopPropagation()}
      tabIndex={-1}
      aria-hidden="true"
      title={hint || undefined}
      data-testid="obj-thumb"
      data-state={state}
      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-panel text-ink-2"
    >
      {state === "ready" && src ? (
        <img src={src} alt="" width={48} height={48} className="h-full w-full object-contain" draggable={false} />
      ) : state === "loading" ? (
        <span className="h-full w-full bg-line/50 motion-safe:animate-pulse" />
      ) : state === "pending" ? (
        <Hourglass className="h-5 w-5" strokeWidth={1.6} />
      ) : (
        <Box className="h-5 w-5" strokeWidth={1.6} />
      )}
      {state === "failed" && <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-warning" />}
    </Link>
  );
}
