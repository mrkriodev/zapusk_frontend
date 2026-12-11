import { Bell, CreditCard, Factory, FlaskConical, FolderOpen, Lightbulb, Megaphone, ShieldCheck, Store, Users, type LucideIcon } from "lucide-react";
import { getLocale, t } from "../i18n/i18n";
import type { AppNotification, NotificationCategory } from "../types/apiTypes/NotificationTypes";

// Категории ТЗ 12.12 и контракта T157 (docs/notifications_bell_api.md): сервер присылает category;
// старые записи — по префиксу kind. «other» — только на клиенте: на сервер не передаётся (422 invalid_category).

export const CATEGORIES: { id: NotificationCategory; label: string; icon: LucideIcon; tone: string }[] = [
  { id: "lab", label: "Лаборатория", icon: FlaskConical, tone: "text-accent" },
  { id: "files", label: "Мои файлы", icon: FolderOpen, tone: "text-accent" },
  { id: "modelplace", label: "Моделплейс", icon: Store, tone: "text-success" },
  { id: "ideas", label: "Идеи", icon: Lightbulb, tone: "text-warning" },
  { id: "factory", label: "Фабрика", icon: Factory, tone: "text-ink-2" },
  { id: "collab", label: "Совместная работа", icon: Users, tone: "text-accent" },
  { id: "billing", label: "Тариф и оплата", icon: CreditCard, tone: "text-ink-2" },
  { id: "security", label: "Безопасность", icon: ShieldCheck, tone: "text-danger" },
  { id: "platform", label: "Платформа", icon: Megaphone, tone: "text-accent" },
  { id: "other", label: "Другое", icon: Bell, tone: "text-ink-2" },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function categoryOf(n: Pick<AppNotification, "kind" | "category">): NotificationCategory {
  if (n.category && BY_ID.has(n.category as NotificationCategory)) return n.category as NotificationCategory;
  const k = n.kind ?? "";
  if (k.startsWith("lab.")) return "lab";
  if (k.startsWith("files.")) return "files";
  if (k.startsWith("listing.") || k.startsWith("purchase")) return "modelplace";
  if (k.startsWith("idea")) return "ideas";
  if (k.startsWith("factory.")) return "factory";
  if (k.startsWith("collab.") || k.startsWith("share.") || k.startsWith("comment.") || k.startsWith("version.")) return "collab";
  if (k.startsWith("plan.") || k.startsWith("promo.") || k.startsWith("billing.")) return "billing";
  if (k.startsWith("security.") || k.startsWith("api.key")) return "security";
  if (k.startsWith("platform.")) return "platform";
  return "other";
}

/** Категории, которые понимает сервер в ?category= */
export const isServerCategory = (c: string): c is Exclude<NotificationCategory, "other"> => c !== "" && c !== "other" && BY_ID.has(c as NotificationCategory);

export const categoryMeta = (n: Pick<AppNotification, "kind" | "category">) => BY_ID.get(categoryOf(n))!;

/** Тон иконки по severity, если сервер его прислал */
export function toneOf(n: AppNotification): string {
  switch (n.severity) {
    case "success": return "text-success";
    case "warning": return "text-warning";
    case "danger": return "text-danger";
    default: return categoryMeta(n).tone;
  }
}

/** Заголовок и тело приходят готовыми на языке ?lang= (контракт T157) */
export const titleOf = (n: AppNotification) => n.title;

/** Что проверить перед переходом: объект мог пропасть — тогда «Объект недоступен» вместо перехода */
export type TargetCheck =
  | { kind: "conversation"; id: string }
  | { kind: "file"; project: string; file: string }
  | { kind: "task"; project: string; task: string };

export type Target = { to: string; external: boolean; check?: TargetCheck };

/**
 * Куда вести по нажатию: идеи — «Мои идеи»; ссылка сервера внутри сайта («/…») — переход в приложении;
 * внешняя http(s) — новая вкладка; link = null — строка не кликабельна.
 * Пути контракта: /?conversation={id}&version={n} — диалог Лаборатории (ведём на /lab?…); /account/knowledge?project={id}&file={id} — файл.
 */
export function targetOf(n: AppNotification): Target | null {
  if (n.kind === "idea_status" || n.kind === "idea_reply") return { to: "/account/ideas", external: false };
  const link = (n.link ?? "").trim();
  if (link.startsWith("/") && !link.startsWith("//")) {
    const url = new URL(link, "https://zapusk.local");
    const conversation = url.searchParams.get("conversation");
    // Ссылки сервера на «/» и /?conversation=… — это Лаборатория (контракт до её переезда); теперь она на /lab, на «/» — лендинг
    const lab = url.pathname === "/" || url.pathname === "/lab";
    if (lab && conversation) return { to: `/lab${url.search}${url.hash}`, external: false, check: { kind: "conversation", id: conversation } };
    if (lab) return { to: `/lab${url.search}${url.hash}`, external: false };
    const project = url.searchParams.get("project");
    const file = url.searchParams.get("file");
    if (url.pathname === "/account/knowledge" && project && file) return { to: link, external: false, check: { kind: "file", project, file } };
    // P4: задача проекта — её могли удалить или участника исключили из проекта
    const task = /^\/projects\/([^/]+)\/tasks\/([^/]+)\/?$/.exec(url.pathname);
    if (task) return { to: link, external: false, check: { kind: "task", project: decodeURIComponent(task[1]), task: decodeURIComponent(task[2]) } };
    return { to: link, external: false };
  }
  if (/^https?:\/\//i.test(link)) return { to: link, external: true };
  const listing = n.payload?.listing_id;
  return typeof listing === "string" ? { to: `/profile#listing-${listing}`, external: false } : null;
}

const exact = (v: string) =>
  new Date(v).toLocaleString(getLocale(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** «5 мин назад», «вчера»; точная дата — для title */
export function relativeTime(v: string, now = Date.now()): { text: string; exact: string } {
  const at = Date.parse(v);
  if (Number.isNaN(at)) return { text: v, exact: v };
  const sec = Math.round((at - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return { text: t("только что"), exact: exact(v) };
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto", style: "short" });
  const [value, unit]: [number, Intl.RelativeTimeFormatUnit] =
    abs < 3600 ? [Math.round(sec / 60), "minute"]
      : abs < 86400 ? [Math.round(sec / 3600), "hour"]
        : abs < 86400 * 7 ? [Math.round(sec / 86400), "day"]
          : [0, "second"];
  if (unit === "second") return { text: new Date(v).toLocaleDateString(getLocale(), { day: "numeric", month: "short" }), exact: exact(v) };
  return { text: rtf.format(value, unit), exact: exact(v) };
}

/** Значок: 1–9, затем «9+» */
export const badgeText = (n: number) => (n > 9 ? "9+" : String(n));

/** «Уведомления: 3 непрочитанных» со склонением по языку интерфейса */
export function bellLabel(n: number): string {
  if (n <= 0) return t("Уведомления");
  // Форма числа по языку интерфейса: в ru 21 — «непрочитанное», в en 21 — множественное
  const form = new Intl.PluralRules(getLocale()).select(n);
  return t(form === "one" ? "Уведомления: {n} непрочитанное" : "Уведомления: {n} непрочитанных", { n });
}
