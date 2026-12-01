// Сервис идей «Лампочка» (ТЗ v6.39, раздел 12.7)

export type IdeaSection = "home" | "core" | "lab" | "mplace" | "fab" | "studio" | "cabinet";
export type IdeaType = "feature" | "improvement" | "product_class" | "knowledge_source" | "other";
export type IdeaStatus = "submitted" | "in_review" | "planned" | "done" | "rejected" | "merged";

export type Idea = {
  id: string;
  /** Номер идеи для пользователя */
  number: number;
  title: string;
  description?: string;
  section: IdeaSection;
  type: IdeaType;
  status: IdeaStatus;
  contact_allowed?: boolean;
  /** Последний опубликованный ответ платформы */
  reply?: string | null;
  reply_at?: string | null;
  /** Ориентировочный этап для «Принята в план» */
  planned_stage?: string | null;
  /** Где посмотреть реализованную идею */
  done_link?: string | null;
  /** Номер идеи, с которой объединена эта */
  merged_into_number?: number | null;
  has_attachment?: boolean;
  submitted_by_agent?: boolean;
  agent_name?: string | null;
  created_at: string;
  updated_at?: string;
};

export type IdeasResponse = { items: Idea[]; total: number };

export type SubmitIdeaArgs = {
  title: string;
  description: string;
  section: IdeaSection;
  type: IdeaType;
  contact_allowed: boolean;
  page_context?: { url: string; user_agent: string; ui_version: string } | null;
  attachment?: File | null;
};
