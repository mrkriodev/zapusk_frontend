import type { Conversation } from "../apiTypes/ConversationTypes";
import type { Listing } from "../apiTypes/ListingTypes";

export type ModelItemProps = {
    model: Conversation
    onOpen: (model: Conversation) => void
    /** false — скачивание закрыто тарифом (T118); на FREE — покупка версии (тарифы v2) */
    canDownload: boolean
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
