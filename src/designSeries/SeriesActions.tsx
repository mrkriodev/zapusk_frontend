import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { Layers } from "lucide-react";
import { t } from "../i18n/i18n";
import { lazyChunk } from "../utils/lazyChunk";
import { baseApi } from "../api/baseApi";
import type { AppDispatch } from "../store/store";
import { isBuilding, useSeriesPoll } from "./seriesPoll";
import { seriesActions, type SeriesAction } from "./seriesActions";
import type { SeriesSelect } from "./DesignSeriesModal";

const DesignSeriesModal = lazyChunk(() => import("./DesignSeriesModal"));

/**
 * Серия строится отдельно от базовой модели: опрос задачи генерации заканчивается с готовностью базы,
 * а итог серии сервер пишет новым сообщением позже. Пока последний ответ ведёт на незавершённую серию,
 * её состояние перечитывается; по завершении — перечитываются сообщения и версии диалога. Серия, уже завершённая
 * к первому показу (история), ленту не перечитывает: её итог уже в сообщениях.
 */
function useSeriesWatch(action: SeriesAction | undefined, chatId: string) {
  const dispatch = useDispatch<AppDispatch>();
  // опрос — пока серия не завершена (seriesPoll: скрытая вкладка, итог, 4xx, неудачи подряд и предел времени — без опроса)
  const status = useSeriesPoll(action).data?.status;
  const seen = useRef(false);
  useEffect(() => {
    if (!action || !status) return;
    if (isBuilding(status)) { seen.current = true; return; }
    if (seen.current) {
      seen.current = false;
      dispatch(baseApi.util.invalidateTags(["Conversations", { type: "Messages", id: chatId }, { type: "Cad", id: chatId }, { type: "Cad", id: action.conversationId }]));
    }
  }, [action, status, chatId, dispatch]);
}

/** select — только у последнего ответа: «Выбрать» есть лишь у актуальной серии, и лишь её итог ждёт лента */
export default function SeriesActions({ links, canDownload, chatId, select }: {
  links: string[]; canDownload: boolean; chatId: string; select?: SeriesSelect;
}) {
  const [open, setOpen] = useState<SeriesAction | null>(null);
  const actions = useMemo(() => seriesActions(links), [links]);
  useSeriesWatch(select ? actions.find((a) => a.kind === "series") ?? actions[0] : undefined, chatId);
  if (!actions.length) return null;
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {actions.map((a) => (
          <button key={`${a.kind}:${a.seriesId}`} type="button" data-series-action={a.kind} onClick={() => setOpen(a)}
            className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-1.5 text-sm text-ink ring-1 ring-line transition-colors hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent">
            <Layers aria-hidden="true" className="h-4 w-4" strokeWidth={1.7} />
            {a.kind === "comparison" ? t("Сравнить варианты") : t("Открыть серию")}
          </button>
        ))}
      </div>
      {open && (
        <Suspense fallback={null}>
          <DesignSeriesModal action={open} canDownload={canDownload} onClose={() => setOpen(null)} select={select} />
        </Suspense>
      )}
    </>
  );
}
