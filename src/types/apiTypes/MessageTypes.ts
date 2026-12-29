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
  /** T207 (d46): сообщение ассистента о неудачной генерации; content — понятная причина (как GET /jobs/{id}.error) */
  generation_failure?: GenerationFailure | null
  /** Участник проекта, написавший в чужой объект; null — автор объекта */
  author?: { id: string; handle: string; name: string | null } | null
}

export interface GenerationFailure {
  job_id: string
  /** Этап сборки (turbopump, nozzle, assembly, geometry…) или шаг pipeline */
  stage: string | null
  failure_code: string | null
}

export interface SendMessageRequest {
  text: string
}

export interface SendMessageArgs {
  conversationId: string
  text: string
}
