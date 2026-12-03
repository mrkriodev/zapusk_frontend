import { createElement, Suspense, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { t } from "../../i18n/i18n";
import { studioPanels } from "./registry";
import type { StudioModel, StudioTool, ViewerContext } from "./types";

type Props = { tool: StudioTool; viewer: ViewerContext; model: StudioModel; onClose: () => void };

/** Панель активного инструмента Студии: справа на компьютере, снизу на телефоне. */
export default function StudioPanel({ tool, viewer, model, onClose }: Props) {
  const Panel = studioPanels.get(tool.id);
  // Есть ли что прокручивать ниже: тогда низ области затухает, чтобы было видно, что панель продолжается
  const scrollRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true });
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => { ro.disconnect(); mo.disconnect(); el.removeEventListener("scroll", update); };
  }, []);
  return (
    <aside data-studio-panel={tool.id} aria-label={t(tool.label)}
      className="flex max-h-[45%] min-h-0 shrink-0 flex-col border-t border-line bg-card lg:max-h-none lg:w-[320px] lg:border-l lg:border-t-0">
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <tool.icon aria-hidden="true" className="h-4 w-4 text-ink-2" strokeWidth={1.8} />
        <h3 className="flex-1 text-sm font-medium text-ink">{t(tool.label)}</h3>
        <button type="button" onClick={onClose} aria-label={t("Закрыть инструмент")}
          className="flex h-7 w-7 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-panel-3">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div ref={scrollRef} data-studio-panel-scroll data-more={more ? "yes" : "no"}
        className={`thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1 ${more ? "[mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)]" : ""}`}>
        <div>
        <Suspense fallback={<div className="flex justify-center py-6 text-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}>
          {Panel && createElement(Panel, { viewer, model, onClose })}
        </Suspense>
        </div>
      </div>
    </aside>
  );
}
