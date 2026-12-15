import type { ListingCatalogFields } from "./ModelplaceTypes";

// Моделплейс: заявки на размещение и уведомления автора (ТЗ 6.68, 12.10.1; moderation-api-contract.md)

export type ListingStatus = "pending" | "changes_requested" | "rejected" | "published" | "withdrawn" | "unpublished" | "hidden_claim";
export type ListingLicense = "personal" | "commercial" | "exclusive";
export type ListingLang = "ru" | "en" | "zh";
export type ListingDecision = "publish" | "changes" | "reject";
export type ListingFieldKey = "title" | "description" | "license" | "price" | "preview" | "category" | "summary" | "tags" | "tech_specs" | "distribution";

export type ListingRevision = {
  id: string;
  n: number;
  version: number;
  geometry_sha256?: string | null;
  title: string;
  description: string;
  license: ListingLicense;
  price_rub: number;
  lang: ListingLang;
  submitted_at: string;
  decision: ListingDecision | null;
  decided_at: string | null;
  withdrawn_at?: string | null;
} & Partial<ListingCatalogFields>;

export type ListingLastDecision = {
  decision: ListingDecision | "export_review";
  reasons: { code: string; text: string }[];
  comment: string | null;
  field_comments: Partial<Record<ListingFieldKey, string>> | null;
  decided_at: string;
};

export type Listing = {
  id: string;
  conversation_id: string;
  status: ListingStatus;
  priority: boolean;
  submitted_at: string;
  due_at: string | null;
  current: ListingRevision;
  published: ListingRevision | null;
  last_decision: ListingLastDecision | null;
  revisions?: ListingRevision[] | null;
  /** Имя агента-автора (если модель разместил агент) */
  agent_name?: string | null;
  /** Снятие с публикации администратором */
  unpublished_at?: string | null;
  unpublish_reason?: { code: string; text: string } | null;
  unpublish_comment?: string | null;
  /** Legal v2: автор согласился показывать своё имя в карточке модели (по умолчанию false — «Автор скрыт») */
  show_author_name?: boolean;
  /** Версия действующего согласия на распространение имени (/legal/consent-modelplace) или null */
  author_name_consent_version?: string | null;
};

export type ListingFields = {
  title: string;
  description: string;
  license: ListingLicense;
  price_rub: number;
  lang: ListingLang;
  /** Согласие показывать имя автора всем посетителям (по умолчанию false) */
  show_author_name?: boolean;
  /** Версия согласия на распространение имени — только при show_author_name=true; PUT /listings/{id} поле игнорирует */
  author_name_consent_version?: string;
} & Partial<ListingCatalogFields>;

export type CreateListingArgs = ListingFields & { conversation_id: string; version: number };
export type UpdateListingArgs = ListingFields & { id: string; version?: number };

// Уведомления — types/apiTypes/NotificationTypes.ts
