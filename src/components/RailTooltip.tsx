import type { ReactNode } from "react";
import { useState } from "react";
import { createPortal } from "react-dom";

type Side = "right" | "bottom-end";
type Pos = { top: number; left?: number; right?: number };

/** Единая всплывающая подсказка с названием элемента: справа от иконки меню или под кнопкой шапки */
export default function RailTooltip({ label, children, side = "right" }: { label: string; children: ReactNode; side?: Side }) {
  const [pos, setPos] = useState<Pos | null>(null);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos(side === "right"
      ? { top: r.top + r.height / 2, left: r.right + 10 }
      : { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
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
          style={{ top: pos.top, left: pos.left, right: pos.right }}
          className={`pointer-events-none fixed z-[60] whitespace-nowrap rounded-lg bg-ink px-3 py-1.5 text-[14px] text-surface shadow-lg ${side === "right" ? "-translate-y-1/2" : ""}`}
        >
          {label}
        </div>,
        document.body,
      )}
    </div>
  );
}
