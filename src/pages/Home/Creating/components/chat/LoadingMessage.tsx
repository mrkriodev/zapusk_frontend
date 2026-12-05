import { lazy, Suspense } from "react";
import { LoaderCircle } from "lucide-react";
import { t } from "../../../../../i18n/i18n";

const ChatSlowNotice = lazy(() => import("./ChatSlowNotice"));

export default function LoadingMessage() {
    return (
        <li className="flex flex-col items-start">
            <div className="mb-4 flex items-center gap-2.5 py-1 text-[15px] text-muted">
                <LoaderCircle className="h-[18px] w-[18px] animate-spin text-ink-2" strokeWidth={1.7} />
                <p className="bg-[linear-gradient(90deg,var(--color-ink-2),var(--color-subtle),var(--color-ink-2))] bg-[length:200%_100%] bg-clip-text text-transparent motion-safe:animate-pulse">{t("Генерируем ответ...")}</p>
            </div>
            {/* T151-7: пояснение о долгом первом ответе — ленивый чанк */}
            <Suspense fallback={null}><ChatSlowNotice /></Suspense>
        </li>
    );
}
