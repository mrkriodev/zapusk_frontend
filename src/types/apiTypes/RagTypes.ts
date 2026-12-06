import type { DocRef } from "./UserFilesTypes";
export type RagDomain = 'all' | 'thermo' | 'hydraulic' | 'structural' | 'geometry' | 'general';

export type RagKnowledgeStatus = 'grounded' | 'no_evidence' | 'unavailable' | 'not_requested';

export interface RagSource {
  citation_id?: number;
  chunk_id?: string;
  source: string;
  page?: number | null;
  chapter?: string | null;
  excerpt?: string | null;
  /** T146: «user» — файл пользователя (user_kb), «core» или нет поля — общее ядро ZAPUSK */
  origin?: "user_file" | "core" | null;
  file_id?: string | null;
  file_name?: string | null;
  /** Место в файле пользователя (zapusk.doc/1 ref) */
  ref?: DocRef | null;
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
