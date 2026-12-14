// Уведомления «Колокольчик» (ТЗ 12.12, решение 67). Сервер: таблица notifications, GET /notifications.

export type NotificationKind =
  | "listing.published" | "listing.changes" | "listing.rejected" | "listing.unpublished" | "purchase_request" | "purchase.answered"
  | "idea_status" | "idea_reply"
  | "lab.generation.done" | "lab.generation.failed" | "lab.calc.done" | "lab.check.failed"
  | "files.processed" | "files.failed" | "files.values_confirm"
  | "security.login_new" | "security.password_changed" | "security.2fa_changed" | "api.key_created"
  | "platform.update" | "platform.notice"
  /* P4: задачи проекта; категория collab, ссылка /projects/{id}/tasks/{task_id} */
  | "collab.task.assigned" | "collab.task.due_soon" | "collab.task.overdue" | "collab.task.review";

export type NotificationCategory =
  | "lab" | "files" | "modelplace" | "ideas" | "factory" | "collab" | "billing" | "security" | "platform" | "other";

export type NotificationSeverity = "info" | "success" | "warning" | "danger";

export type AppNotification = {
  id: string;
  kind: NotificationKind | string;
  /** Этап 1 бэкенда; без поля категория выводится из kind */
  category?: NotificationCategory | string | null;
  severity?: NotificationSeverity | string | null;
  title: string;
  body: string;
  link: string | null;
  payload: {
    listing_id?: string;
    decision?: string;
    revision_n?: number;
    reason_codes?: string[];
    /* kind = idea_status | idea_reply */
    idea_id?: string;
    number?: number;
    status?: string;
    reply_present?: boolean;
    [key: string]: unknown;
  } | null;
  created_at: string;
  read_at: string | null;
};

export type NotificationsResponse = {
  items: AppNotification[];
  unread: number;
  /** Курсор следующей страницы (этап 1); без него — подгрузка по offset */
  next_cursor?: string | null;
  total?: number;
};

/** GET /notifications/unread-count (контракт T157): категорий без непрочитанных в by_category нет */
/** by_category = null — старый сервер без ручки, разбивки нет */
export type UnreadCount = { unread: number; by_category: Partial<Record<NotificationCategory, number>> | null };

export type NotificationsArgs = {
  lang: string;
  limit: number;
  unread?: boolean;
  category?: string | null;
  cursor?: string | null;
  offset?: number;
};
