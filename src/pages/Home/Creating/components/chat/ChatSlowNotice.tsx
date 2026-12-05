// T151-7: ленивый чанк — через 20 с ожидания пояснение, что первый ответ после простоя идёт до 3 минут
import { useEffect, useRef, useState } from "react";
import { t } from "../../../../../i18n/i18n";
import { CHAT_SLOW_NOTICE_S } from "../../../../../api/repository/ConversationsApi";

export default function ChatSlowNotice() {
    const [slow, setSlow] = useState(false);
    const ref = useRef<HTMLParagraphElement>(null);
    useEffect(() => {
        const timer = window.setTimeout(() => setSlow(true), CHAT_SLOW_NOTICE_S * 1000);
        return () => window.clearTimeout(timer);
    }, []);
    useEffect(() => {
        if (slow) ref.current?.scrollIntoView({ block: "nearest" });
    }, [slow]);
    return slow ? (
        <p ref={ref} data-testid="chat-slow-notice" role="status" className="-mt-3 mb-4 pl-[28px] text-xs text-ink-2">
            {t("Первый ответ после перерыва — до 3 минут.")}
        </p>
    ) : null;
}
