import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { skipToken } from "@reduxjs/toolkit/query";
import { Layers } from "lucide-react";
import { t } from "../i18n/i18n";
import { lazyChunk } from "../utils/lazyChunk";
import { baseApi } from "../api/baseApi";
import type { AppDispatch } from "../store/store";
import { useGetDesignSeriesQuery } from "./designSeriesApi";
import { seriesActions, type SeriesAction } from "./seriesActions";

const DesignSeriesModal = lazyChunk(() => import("./DesignSeriesModal"));

const SERIES_POLL_MS = 3000;
// серии, по завершении которых лента уже перечитана (чтобы не перечитывать её при каждом показе)
const refreshed = new Set<string>();

/**
 * Серия строится отдельно от базовой модели: опрос задачи генерации заканчивается с готовностью базы,
 * а итог серии сервер пишет новым сообщением позже. Пока последний ответ ведёт на незавершённую серию,
 * её состояние перечитывается; по завершении — перечитываются сообщения и версии диалога.
 */
function useSeriesWatch(action: SeriesAction | undefined, chatId: string) {
  const dispatch = useDispatch<AppDispatch>();
  const q = useGetDesignSeriesQuery(action ?? skipToken);
  const status = q.data?.status;
  const building = status === "queued" || status === "running";
  // опрос — пока серия не завершена; 404/403 (серии нет) и итог — без опроса
  useGetDesignSeriesQuery(action && building && !q.isError ? action : skipToken, { pollingInterval: SERIES_POLL_MS, skipPollingIfUnfocused: true });
  const seen = useRef(false);
  useEffect(() => {
    if (!action || !status) return;
    if (status === "queued" || status === "running") { seen.current = true; return; }
    if (seen.current || !refreshed.has(action.seriesId)) {
      refreshed.add(action.seriesId);
      seen.current = false;
      dispatch(baseApi.util.invalidateTags(["Conversations", { type: "Messages", id: chatId }, { type: "Cad", id: chatId }, { type: "Cad", id: action.conversationId }]));
    }
  }, [action, status, chatId, dispatch]);
}

export default function SeriesActions({ links, canDownload, latest, chatId }: { links: string[]; canDownload: boolean; latest: boolean; chatId: string }) {
  const [open, setOpen] = useState<SeriesAction | null>(null);
  const actions = useMemo(() => seriesActions(links), [links]);
  useSeriesWatch(latest ? actions.find((a) => a.kind === "series") ?? actions[0] : undefined, chatId);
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
          <DesignSeriesModal action={open} canDownload={canDownload} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </>
  );
}
