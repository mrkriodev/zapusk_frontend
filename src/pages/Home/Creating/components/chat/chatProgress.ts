// T186: подписи этапов ответа ИИ для индикатора ожидания
import { t } from "../../../../../i18n/i18n";
import type { DialogProgressOut } from "../../../../../types/apiTypes/DialogTypes";

/** T186: опрос этапа ответа ИИ раз в 1,5 с */
export const CHAT_PROGRESS_POLL_MS = 1500;

export function stageLabel(progress?: DialogProgressOut): string {
    switch (progress?.stage) {
        case "received":
        case "range_check":
            return t("Проверяю значения…");
        case "parsing":
            return t("Разбираю сообщение…");
        case "queued":
            return progress.queue_position ? t("В очереди к модели ({n})…", { n: progress.queue_position }) : t("В очереди к модели…");
        case "model":
            return t("Модель формирует ответ…");
        case "knowledge":
            return t("Ищу в Ядре знаний…");
        case "applying":
        case "done":
            return t("Обновляю черновик…");
        default:
            return t("Генерируем ответ...");
    }
}
