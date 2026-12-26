/**
 * Обновления платформы (T145, этап 1): типы, справочники и права.
 * Контракт API v1 (infra_backend_dev, feature/platform-updates): /v1/admin/updates. Кнопки — по can.* от сервера;
 * расчёт по ролям — запасной вариант, если can не пришёл.
 */
import { apiPath, send } from "./api";
import type { AdminMe } from "./types";

export type UpdateKind = "new" | "improve" | "fix" | "security" | "infra" | "knowledge";
export type UpdateAudience = "users" | "admins" | "internal";
export type UpdateStatus = "draft" | "review" | "published" | "archived";
export type UpdateEnv = "prod" | "test" | "admin";
export type MediaRole = "before" | "after" | "screen" | "diagram";

export type UpdateMedia = {
  id: string;
  caption: string;
  role: MediaRole;
  sort: number;
  mime?: string;
  size?: number;
  width?: number | null;
  height?: number | null;
  url?: string | null;
  thumb_url?: string | null;
};

export type UpdateLink = { kind: "pr" | "commit" | "deploy"; repo: string; ref: string; url: string };
export type Person = { id?: string; name?: string | null; email?: string | null } | null;
export type UpdateCan = { edit?: boolean; submit?: boolean; publish?: boolean; archive?: boolean; delete?: boolean };

export type PlatformUpdate = {
  id: string;
  title: string;
  summary: string;
  /** только в карточке (UpdateDetailOut) */
  body?: string;
  kind: UpdateKind;
  areas: string[];
  audience: UpdateAudience;
  status: UpdateStatus;
  released_at: string | null;
  environment: UpdateEnv;
  version: string | null;
  tz_refs: string[];
  tasks: string[];
  links: UpdateLink[];
  media: UpdateMedia[];
  /** первая картинка по sort — превью в ленте */
  preview?: UpdateMedia | null;
  author: Person;
  author_agent: string | null;
  published_by?: Person;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  /** Права от сервера */
  can?: UpdateCan;
  /** T157: «Сообщить пользователям» (колокольчик). undefined — сервер без этой функции, блок не показываем */
  notify_users?: boolean;
  /** Время рассылки platform.update или null; рассылка уходит один раз */
  users_notified_at?: string | null;
};

export type RevisionAction = "create" | "edit" | "submit" | "publish" | "archive" | "media_add" | "media_edit" | "media_delete" | "import" | "spec_sync_conflict" | "autopublish_hold";
export type UpdateRevision = { id: string; actor: Person; actor_agent?: string | null; action: RevisionAction; diff?: Record<string, [unknown, unknown]> | null; at: string };
export type UpdateDetail = PlatformUpdate & { body: string; revisions?: UpdateRevision[]; warnings?: string[] };
export type UpdateList = { items: PlatformUpdate[]; total: number; page: number; page_size: number };
export type ImportResult = { created: number; merged: number; released: number; skipped: number; errors?: string[] };

export const ACTION: Record<RevisionAction, string> = {
  create: "Создано",
  edit: "Изменено",
  submit: "Отправлено на проверку",
  publish: "Опубликовано",
  archive: "В архив",
  media_add: "Добавлена картинка",
  media_edit: "Изменена картинка",
  media_delete: "Удалена картинка",
  spec_sync_conflict: "Предложение синхронизации ТЗ",
  import: "Импорт из PR",
  autopublish_hold: "Задержано автопубликацией",
};

/** Причины задержки автопубликации (api/platform_updates_deploylog.py: publish_problems, _warnings, check_failed).
 *  Сервер без новых проверок присылает только часть кодов; неизвестный код показываем как есть. */
export const HOLD_REASON: Record<string, string> = {
  title_empty: "нет заголовка",
  summary_empty: "нет краткого описания",
  title_too_long: "заголовок длиннее допустимого",
  summary_too_long: "краткое описание длиннее допустимого",
  body_too_long: "текст длиннее допустимого",
  areas: "не указаны разделы",
  flag: "имя флага или настройки",
  path: "путь или имя файла",
  code: "маршрут API или идентификатор кода",
  ip: "IP-адрес",
  email: "адрес почты",
  user_host: "логин@хост",
  url: "адрес или процентное кодирование",
  image: "образ контейнера",
  secret: "упоминание секрета (token, password и т. п.)",
  secret_ru: "упоминание пароля, токена или ключа",
  domain: "домен, кроме zapusk.io",
  person: "имя человека",
  mixed_script: "смешанные алфавиты в слове",
  surname: "запрещённая фамилия",
  surnames_unset: "не задан список фамилий, проверка неполная",
  lre_details: "подробности ЖРД в записи для пользователей",
  no_media: "нет картинки",
  check_failed: "сбой проверки",
};

/** Коды причин из diff ревизии autopublish_hold ({problems: [было, стало]}), без повторов; любой другой вид — пустой список */
export function holdReasons(diff: UpdateRevision["diff"]): string[] {
  const v: unknown = diff?.problems;
  const list = Array.isArray(v) && v.length === 2 && (v[1] === null || Array.isArray(v[1])) ? v[1] : v;
  return Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === "string" && x !== ""))] : [];
}

export const holdLabel = (code: string) => HOLD_REASON[code] ?? code;

/** Свои агенты ленты (api/platform_updates_deploylog.py: OWN_AGENTS); правка кем-то другим — «чужая» */
export const OWN_AGENTS = ["журнал выкаток", "автопубликация", "синхронизация ТЗ"];
const foreign = (r: UpdateRevision) => !!r.actor || !r.actor_agent || !OWN_AGENTS.includes(r.actor_agent);

/** Последняя задержка черновика: ревизии идут от новых к старым; после публикации или архива — нет.
 *  edited — после задержки запись правил человек или чужой агент: автопубликация её больше не проверяет. */
export function lastHold(u: UpdateDetail): { at: string; reasons: string[]; edited: boolean } | null {
  if (u.status !== "draft" && u.status !== "review") return null;
  const revs = u.revisions ?? [];
  const i = revs.findIndex((x) => x.action === "autopublish_hold");
  if (i < 0) return null;
  const reasons = holdReasons(revs[i].diff);
  return reasons.length ? { at: revs[i].at, reasons, edited: revs.slice(0, i).some(foreign) } : null;
}

/** Подписи полей в истории правок и в ошибке update_incomplete (missing[]) */
export const FIELD: Record<string, string> = {
  title: "заголовок", summary: "краткое описание", body: "текст", kind: "вид", areas: "разделы", audience: "аудитория",
  environment: "среда", version: "версия", tz_refs: "пункты ТЗ", tasks: "задачи", links: "связи", released_at: "дата выпуска", status: "статус",
  media: "картинка", caption: "подпись", role: "роль", sort: "порядок",
};

export const KIND: Record<UpdateKind, [string, "accent" | "success" | "warning" | "danger" | "neutral"]> = {
  new: ["Новое", "accent"],
  improve: ["Улучшение", "success"],
  fix: ["Исправление", "warning"],
  security: ["Безопасность", "danger"],
  infra: ["Инфраструктура", "neutral"],
  knowledge: ["Ядро знаний", "neutral"],
};

// «Проекты» и «Справочник» — решение Игоря 19.12 13:47, тот же список, что AREAS в api/platform_updates.py
export const AREAS = ["Лаборатория", "Студия", "Проекты", "Моделплейс", "Фабрика", "Ядро знаний", "Справочник", "Идеи", "Тарифы", "Вход и аккаунт", "Админка", "API и агенты", "Инфраструктура"] as const;

export const AUDIENCE: Record<UpdateAudience, string> = { users: "Пользователи", admins: "Администраторы", internal: "Внутреннее" };
export const STATUS: Record<UpdateStatus, [string, "neutral" | "warning" | "success" | "accent"]> = {
  draft: ["Черновик", "neutral"],
  review: ["На проверке", "warning"],
  published: ["Опубликовано", "success"],
  archived: ["В архиве", "neutral"],
};
export const ENV: Record<UpdateEnv, string> = { prod: "prod", test: "test", admin: "admin" };
export const MEDIA_ROLE: Record<MediaRole, string> = { before: "До", after: "После", screen: "Экран", diagram: "Схема" };

export const LIMITS = { title: 120, summary: 300, body: 20_000, caption: 200, media: 10, fileBytes: 5 * 1024 * 1024 };
export const MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Шаблон текста записи (ТЗ, редактор) */
export const BODY_TEMPLATE = `## Что нового

## Как пользоваться

## Ограничения

## Что изменилось для пользователя
`;

/** Проверка файла до загрузки: формат и размер (сервер проверяет то же самое) */
export function mediaProblem(file: File): string | null {
  if (!MEDIA_TYPES.includes(file.type)) return `«${file.name}»: формат не поддерживается. Можно PNG, JPEG, WEBP или GIF.`;
  if (file.size > LIMITS.fileBytes) return `«${file.name}»: файл больше 5 МБ (${(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} МБ). Уменьшите картинку или сохраните в WEBP.`;
  return null;
}

const has = (me: AdminMe | null | undefined, ...roles: string[]) => !!me?.roles?.some((r) => roles.includes(r));

/** Создавать черновики: superadmin, core_engineer, agent_owner */
export const canCreate = (me: AdminMe | null | undefined) => has(me, "superadmin", "core_engineer", "agent_owner");
export const canPublish = (me: AdminMe | null | undefined) => has(me, "superadmin");

/** Рассылка уходит сразу при включении флага: запись уже опубликована для пользователей в prod и ещё не рассылалась */
export const notifiesNow = (u: PlatformUpdate) =>
  u.audience === "users" && u.environment === "prod" && u.status === "published" && !u.users_notified_at;

const mine = (u: PlatformUpdate, me: AdminMe | null | undefined) => !!me && u.author?.id === me.user_id;

/** Права на запись: can.* от сервера; без него — superadmin всё, core_engineer и agent_owner — свои draft/review */
export function rights(u: PlatformUpdate, me: AdminMe | null | undefined): Required<UpdateCan> {
  const su = has(me, "superadmin");
  const own = has(me, "core_engineer", "agent_owner") && (u.status === "draft" || u.status === "review") && mine(u, me);
  const edit = u.can?.edit ?? (su || own);
  return {
    edit,
    submit: u.can?.submit ?? (edit && u.status === "draft"),
    publish: u.can?.publish ?? (su && u.status !== "published" && u.status !== "archived"),
    archive: u.can?.archive ?? (su && u.status !== "archived"),
    delete: u.can?.delete ?? su,
  };
}

export const mediaPath = (updateId: string, m: UpdateMedia, thumb = false) => {
  const url = thumb ? m.thumb_url : m.url;
  if (url) return apiPath(url);
  return `/admin/updates/${encodeURIComponent(updateId)}/media/${encodeURIComponent(m.id)}${thumb ? "/thumb" : ""}`;
};

/** Номера задач T### из строки поиска или списка через запятую */
export const TASK_RE = /\bT\d{2,4}\b/gi;
export const parseTasks = (s: string) => [...new Set((s.match(TASK_RE) ?? []).map((x) => x.toUpperCase()))];
export const splitList = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

/** Ссылка на GitHub → связь: PR, коммит или выкатка (остальные — как выкатка) */
export function parseLink(url: string): UpdateLink | null {
  const u = url.trim();
  if (!/^https?:\/\//.test(u)) return null;
  const m = /github\.com\/([^/]+\/[^/]+)\/(pull|commit)\/([^/?#]+)/.exec(u);
  if (m) return { kind: m[2] === "pull" ? "pr" : "commit", repo: m[1], ref: m[3], url: u };
  return { kind: "deploy", repo: "", ref: u, url: u };
}

export const personLabel = (p: Person | undefined) => (p ? p.name || p.email || "—" : "—");

/** Загрузка картинки: multipart/form-data, Content-Type с границей ставит браузер; ошибки — ApiError, как у api() */
export async function apiForm<T>(path: string, form: FormData, method = "POST"): Promise<T> {
  const response = await send(path, { method, body: form });
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
