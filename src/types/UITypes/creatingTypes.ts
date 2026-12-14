import type { RefObject } from "react";
import type { CadDownloadFormat, CadState } from "../apiTypes/CadTypes";

type PartType = "case" | "holder" | "adapter" | "mount" | "decor" | "other" | ""

type Material = "PLA" | "PETG" | "ABS" | "TPU" | "Resin" | "unknown" | ""

type StrengthLevel = "light" | "normal" | "strong" | "max" | ""

type Supports = "allowed" | "avoid" | "none" | ""

type EdgeStyle = "sharp" | "rounded" | "chamfer" | ""

export type StlParamsForm = {
  partType: PartType
  purpose: string

  lengthMm: string
  widthMm: string
  heightMm: string
  wallThicknessMm: string

  material: Material
  strengthLevel: StrengthLevel
  supports: Supports
  edgeStyle: EdgeStyle

  extraPrompt: string
}

export type Message = {
  id: number
  text: string
  isUser: boolean
  hasFile?: boolean
}

export type Chat = {
    id: string;
    user_id: string;
    title: string | null;
    current_version: number | null;
    message_count: number;
    created_at: string;
    updated_at: string;
}

export type ChatItemProps = {
    item: Chat
    activeChat: string | null
    setActiveChat: (e: string) => void
    onDeleteClick: () => void
    /** anchor — кнопка, от которой открывается список моделей (поповер встаёт рядом с ней) */
    onModelsClick: (anchor: HTMLElement) => void
}

export type CadModel = {
  id: string
  conversationId: string
  version: number
  format: CadDownloadFormat
  fileName: string
  name: string
  time: string
}

export type CadVersionModel = {
  cad: CadState;
  id: string
  conversationId: string
  version: number
  createdAt: string
  hasStl: boolean
  hasStep: boolean
  /** T122 */
  has3mf?: boolean
  hasModelParams: boolean
}

// modal props

export type DeleteModalProps = {
  chat: Chat | null
  onCancel: () => void
  onConfirm: () => void
}

export type CreateModalProps = {
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  /** T189: гостю заранее объясняем, что создание — после бесплатного входа */
  guest?: boolean;
}

export type CadModalListProps = {
  models: CadVersionModel[]
  isLoading: boolean
  isDownloadingId: string | null
  onDownload: (model: CadModel) => void
  /** false — файлы модели не скачиваются (тариф FREE, T118) */
  canDownload?: boolean
  onReport: (model: CadVersionModel) => void
  onView: (model: CadVersionModel) => void
  onClose: () => void
  popoverRef: RefObject<HTMLDivElement | null>
  /** Верх кнопки-якоря в окне, px: на десктопе поповер открывается на её уровне */
  anchorTop?: number | null
  /** C3: автор может вернуть старую версию (кнопка — только если сервер умеет, см. hasLabDna) */
  canRestore?: boolean
}
