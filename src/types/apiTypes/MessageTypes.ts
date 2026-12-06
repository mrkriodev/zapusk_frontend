export type MessageRole = "user" | "assistant"

export interface Message {
  id: string
  conversation_id: string
  role: MessageRole
  content: string
  cad_state_id: string | null
  has_model_params: boolean
  created_at: string
  /** T184: сообщение-вложение «Файл: имя» — файл живёт в «Моих файлах», удаление сообщения его не трогает */
  attachment?: { file_id: string; name: string; size: number; ext: string } | null
}

export interface SendMessageRequest {
  text: string
}

export interface SendMessageArgs {
  conversationId: string
  text: string
}
