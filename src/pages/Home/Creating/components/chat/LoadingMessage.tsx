import { Suspense } from "react";
import { lazyChunk } from "../../../../../utils/lazyChunk";
import { LoaderCircle } from "lucide-react";
import { t } from "../../../../../i18n/i18n";
import { useGetChatProgressQuery } from "../../../../../api/repository/ConversationsApi";
import { CHAT_PROGRESS_POLL_MS, stageLabel } from "./chatProgress";

const ChatSlowNotice = lazyChunk(() => import("./ChatSlowNotice"));

interface Props {
    conversationId?: string | null;
    requestId?: string | null;
}

export default function LoadingMessage({ conversationId, requestId }: Props) {
    const skip = !conversationId || !requestId;
    const { data } = useGetChatProgressQuery(
        { conversationId: conversationId ?? "", requestId: requestId ?? "" },
        { skip, pollingInterval: CHAT_PROGRESS_POLL_MS },
    );
    const progress = skip ? undefined : data;
    const seconds = progress?.known && progress.elapsed_s != null ? Math.floor(progress.elapsed_s) : null;
    // Пояснение о долгом ответе нужно только когда ход ждёт модель (быстрый путь его не показывает)
    const slowPossible = !progress?.known || ["queued", "model", "knowledge"].includes(progress.stage);
    return (
        <li className="flex flex-col items-start">
            <div className="mb-4 flex items-center gap-2.5 py-1 text-[15px] text-muted">
                <LoaderCircle className="h-[18px] w-[18px] animate-spin text-ink-2" strokeWidth={1.7} />
                <p data-testid="chat-progress" data-stage={progress?.stage ?? "working"} role="status" aria-live="polite" className="bg-[linear-gradient(90deg,var(--color-ink-2),var(--color-subtle),var(--color-ink-2))] bg-[length:200%_100%] bg-clip-text text-transparent motion-safe:animate-pulse">
                    {stageLabel(progress)}
                    {seconds != null && seconds >= 1 && <span className="ml-1.5 tabular-nums">{t("{s} с", { s: seconds })}</span>}
                </p>
            </div>
            {/* T151-7: пояснение о долгом первом ответе — ленивый чанк */}
            {slowPossible && <Suspense fallback={null}><ChatSlowNotice /></Suspense>}
        </li>
    );
}
