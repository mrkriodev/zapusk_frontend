import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { t } from "../../../../../i18n/i18n";
import { CHAT_SLOW_NOTICE_S } from "../../../../../api/repository/ConversationsApi";

export default function LoadingMessage() {
    // T151-7: первый ответ после простоя может идти минуты — говорим об этом, а не молча крутим индикатор
    const [slow, setSlow] = useState(false);
    const noticeRef = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        const timer = window.setTimeout(() => setSlow(true), CHAT_SLOW_NOTICE_S * 1000);
        return () => window.clearTimeout(timer);
    }, []);
    useEffect(() => {
        if (slow) noticeRef.current?.scrollIntoView({ block: "nearest" });
    }, [slow]);
    return (
        <li className="flex justify-start">
            <div className="mb-4 flex flex-col gap-1 py-1">
                <div className="flex items-center gap-2.5 text-[15px] text-muted">
                    <LoaderCircle className="h-[18px] w-[18px] animate-spin text-ink-2" strokeWidth={1.7} />
                    <p className="bg-[linear-gradient(90deg,var(--color-ink-2),var(--color-subtle),var(--color-ink-2))] bg-[length:200%_100%] bg-clip-text text-transparent motion-safe:animate-pulse">{t("Генерируем ответ...")}</p>
                </div>
                {slow && (
                    <p ref={noticeRef} data-testid="chat-slow-notice" role="status" className="pl-[28px] text-xs text-ink-2">
                        {t("Ответ готовится дольше обычного: после перерыва первый ответ может занять до 3 минут. Не закрывайте страницу.")}
                    </p>
                )}
            </div>
        </li>
    );
}
