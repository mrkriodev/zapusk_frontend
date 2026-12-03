import { createElement, Suspense } from "react";
import { Loader2, X } from "lucide-react";
import { t } from "../../i18n/i18n";
import { studioPanels } from "./registry";
import type { StudioModel, StudioTool, ViewerContext } from "./types";

type Props = { tool: StudioTool; viewer: ViewerContext; model: StudioModel; onClose: () => void };

/** Панель активного инструмента Студии: справа на компьютере, снизу на телефоне. */
export default function StudioPanel({ tool, viewer, model, onClose }: Props) {
  const Panel = studioPanels.get(tool.id);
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
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">
        <Suspense fallback={<div className="flex justify-center py-6 text-muted"><Loader2 className="h-5 w-5 animate-spin" /></div>}>
          {Panel && createElement(Panel, { viewer, model, onClose })}
        </Suspense>
      </div>
    </aside>
  );
}
