import type { ReactNode } from "react";
import { useState } from "react";
import { createPortal } from "react-dom";

/** Подсказка с названием пункта справа от иконки свёрнутого меню */
export default function RailTooltip({ label, children }: { label: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos({ top: r.top + r.height / 2, left: r.right + 10 });
  };
  return (
    <div
      className="relative"
      onMouseEnter={(e) => show(e.currentTarget)}
      onMouseLeave={() => setPos(null)}
      onFocus={(e) => show(e.currentTarget)}
      onBlur={() => setPos(null)}
      onClick={() => setPos(null)}
    >
      {children}
      {pos && createPortal(
        <div
          role="tooltip"
          style={{ top: pos.top, left: pos.left }}
          className="pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-3 py-1.5 text-[14px] text-surface shadow-lg"
        >
          {label}
        </div>,
        document.body,
      )}
    </div>
  );
}
