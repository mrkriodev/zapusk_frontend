import type { Conversation } from "../apiTypes/ConversationTypes";
import type { Listing } from "../apiTypes/ListingTypes";

export type ModelItemProps = {
    model: Conversation
    isDownloading: boolean
    onOpen: (model: Conversation) => void
    /** Нет — скачивание закрыто тарифом (T118) */
    onDownload?: (model: Conversation) => void
    /** Тарифы v2: скачать купленную на FREE версию (формат stl | step) */
    onPurchasedDownload?: (model: Conversation, format: string) => void
    onDelete: (model: Conversation) => void
    /** Заявка в Моделплейс по этому объекту (последняя), если есть */
    listing?: Listing | null
    /** Действие с заявкой выполняется */
    listingBusy?: boolean
    onPublish: (model: Conversation) => void
    onEditListing: (model: Conversation, listing: Listing) => void
    onWithdraw: (model: Conversation, listing: Listing) => void
    onView: (model: Conversation) => void
    onOrder: (model: Conversation) => void
    /** C6 / T93: пакет с паспортом и «Отправить на Фабрику» — только при features.export_package (zapusk #253) */
    exportActions?: {
        onDownloadPackage?: (model: Conversation) => void
        onSendToFactory: (model: Conversation) => void
        busy: "package" | "handoff" | null
    }
    /** P2 (9.6): «В проект» — только при включённом разделе «Проекты» */
    onAddToProject?: (model: Conversation) => void
}
