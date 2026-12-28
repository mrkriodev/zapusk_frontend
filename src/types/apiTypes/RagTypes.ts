import type { DocRef } from "./UserFilesTypes";
export type RagDomain = 'all' | 'thermo' | 'hydraulic' | 'structural' | 'geometry' | 'general';

export type RagKnowledgeStatus = 'grounded' | 'no_evidence' | 'unavailable' | 'not_requested';

export interface RagSource {
  citation_id?: number;
  chunk_id?: string;
  source: string;
  page?: number | null;
  /** Последняя страница, если фрагмент (или цитата) идёт через несколько страниц: «стр. page–page_end» */
  page_end?: number | null;
  chapter?: string | null;
  excerpt?: string | null;
  /** T146: «user» — файл пользователя (user_kb), «core» или нет поля — общее ядро ZAPUSK */
  origin?: "user_file" | "core" | null;
  file_id?: string | null;
  file_name?: string | null;
  /** Место в файле пользователя (zapusk.doc/1 ref) */
  ref?: DocRef | null;
  /** Сведения об источнике и короткие цитаты: поля необязательны, без них вид прежний */
  title?: string | null;
  authors?: string | null;
  source_url?: string | null;
  license?: string | null;
  license_url?: string | null;
  display_mode?: "full" | "quote" | null;
  truncated?: boolean | null;
  /** Источник распознан со скана (OCR): числа стоит сверить с оригиналом. Нет поля — обычный текст */
  ocr?: boolean | null;
}

export interface RagAskRequest {
  query: string;
  domain?: RagDomain;
  /** T184: прочитанные вложения чата — поиск только по ним (до 20) */
  file_ids?: string[];
}

export interface RagAskResponse {
  query: string;
  answer: string;
  knowledge_status: RagKnowledgeStatus;
  sources?: RagSource[];
}
