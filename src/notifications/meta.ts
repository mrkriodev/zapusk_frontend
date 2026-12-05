import { Bell, CreditCard, Factory, FlaskConical, FolderOpen, Lightbulb, Megaphone, ShieldCheck, Store, Users, type LucideIcon } from "lucide-react";
import { getLocale, t } from "../i18n/i18n";
import type { AppNotification, NotificationCategory } from "../types/apiTypes/NotificationTypes";

// Категории ТЗ 12.12: сервер этапа 1 присылает category; старые записи — по префиксу kind.

export const CATEGORIES: { id: NotificationCategory; label: string; icon: LucideIcon; tone: string }[] = [
  { id: "lab", label: "Лаборатория", icon: FlaskConical, tone: "text-accent" },
  { id: "files", label: "Мои файлы", icon: FolderOpen, tone: "text-accent" },
  { id: "modelplace", label: "Моделплейс", icon: Store, tone: "text-success" },
  { id: "ideas", label: "Идеи", icon: Lightbulb, tone: "text-warning" },
  { id: "factory", label: "Фабрика", icon: Factory, tone: "text-ink-2" },
  { id: "collab", label: "Совместная работа", icon: Users, tone: "text-accent" },
  { id: "plan", label: "Тариф и оплата", icon: CreditCard, tone: "text-ink-2" },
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
  if (k.startsWith("share.") || k.startsWith("comment.") || k.startsWith("version.")) return "collab";
  if (k.startsWith("plan.") || k.startsWith("promo.") || k.startsWith("billing.")) return "plan";
  if (k.startsWith("security.") || k.startsWith("api.key")) return "security";
  if (k.startsWith("platform.")) return "platform";
  return "other";
}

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

/** Прежние заголовки модерации, которые сервер отдаёт по-русски */
const TITLE: Record<string, string> = {
  "listing.published": "Модель опубликована",
  "listing.changes": "Заявка на доработке",
  "listing.rejected": "Заявка отклонена",
};
export const titleOf = (n: AppNotification) => (TITLE[n.kind] ? t(TITLE[n.kind]) : n.title);

/**
 * Куда вести по нажатию: идеи — «Мои идеи»; ссылка сервера внутри сайта («/…») — переход в приложении;
 * внешняя http(s) — новая вкладка; иначе — никуда.
 */
export function targetOf(n: AppNotification): { to: string; external: boolean } | null {
  if (n.kind === "idea_status" || n.kind === "idea_reply") return { to: "/account/ideas", external: false };
  const link = (n.link ?? "").trim();
  if (link.startsWith("/") && !link.startsWith("//")) return { to: link, external: false };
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
