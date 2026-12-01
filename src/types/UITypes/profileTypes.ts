import type { Conversation } from "../apiTypes/ConversationTypes";

export type ModelItemProps = {
    model: Conversation
    isDownloading: boolean
    onOpen: (model: Conversation) => void
    onDownload: (model: Conversation) => void
    onDelete: (model: Conversation) => void
    isListed: boolean
    onPublish: (model: Conversation) => void
    onWithdraw: (model: Conversation) => void
    onView: (model: Conversation) => void
    onOrder: (model: Conversation) => void
}
