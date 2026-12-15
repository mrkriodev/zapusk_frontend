/**
 * Подписи меню и заголовки разделов админки на трёх языках платформы.
 * Интерфейс админки сейчас русский; язык можно переключить ключом
 * localStorage «zapusk.admin.lang» (ru | en | zh) — пока без переключателя в UI.
 */
export type AdminLang = "ru" | "en" | "zh";

const DICT = {
  "nav.dashboard": { ru: "Сводка", en: "Overview", zh: "概览" },
  "nav.users": { ru: "Пользователи", en: "Users", zh: "用户" },
  "nav.objects": { ru: "Объекты", en: "Objects", zh: "对象" },
  "nav.jobs": { ru: "Очередь заданий", en: "Job queue", zh: "任务队列" },
  "nav.moderation": { ru: "Модерация", en: "Moderation", zh: "审核" },
  "nav.modelplace": { ru: "Моделплейс", en: "Modelplace", zh: "模型市场" },
  "nav.modelplace.catalog": { ru: "Каталог", en: "Catalog", zh: "目录" },
  "nav.terms": { ru: "Словари автопроверки", en: "Auto-check dictionaries", zh: "自动检查词典" },
  "nav.reasons": { ru: "Правила модерации", en: "Moderation rules", zh: "审核规则" },
  "nav.factory": { ru: "Фабрика", en: "Factory", zh: "工厂" },
  "nav.ideas": { ru: "Идеи", en: "Ideas", zh: "创意" },
  "nav.ideas.list": { ru: "Все идеи", en: "All ideas", zh: "全部创意" },
  "nav.idea_templates": { ru: "Шаблоны ответов", en: "Reply templates", zh: "回复模板" },
  "nav.knowledge": { ru: "Ядро знаний", en: "Knowledge core", zh: "知识核心" },
  "nav.infra": { ru: "Инфраструктура", en: "Infrastructure", zh: "基础设施" },
  "nav.agents": { ru: "Агенты", en: "Agents", zh: "智能体" },
  "nav.billing": { ru: "Платежи", en: "Payments", zh: "支付" },
  "nav.credits": { ru: "Кредиты", en: "Credits", zh: "积分" },
  "nav.updates": { ru: "Обновления платформы", en: "Platform updates", zh: "平台更新" },
  "nav.members": { ru: "Администраторы", en: "Administrators", zh: "管理员" },
  "nav.audit": { ru: "Журнал", en: "Audit log", zh: "日志" },
  "nav.sections": { ru: "Разделы", en: "Sections", zh: "栏目" },
  "nav.collapse": { ru: "Свернуть меню", en: "Collapse menu", zh: "收起菜单" },
  "nav.expand": { ru: "Развернуть меню", en: "Expand menu", zh: "展开菜单" },
  "nav.breadcrumbs": { ru: "Навигационная цепочка", en: "Breadcrumbs", zh: "导航路径" },
  "reasons.title": { ru: "Правила модерации", en: "Moderation rules", zh: "审核规则" },
} as const satisfies Record<string, Record<AdminLang, string>>;

export type AdminKey = keyof typeof DICT;

export function adminLang(): AdminLang {
  try {
    const v = localStorage.getItem("zapusk.admin.lang");
    if (v === "en" || v === "zh") return v;
  } catch {
    /* нет доступа к localStorage — русский */
  }
  return "ru";
}

export const t = (key: AdminKey, lang: AdminLang = adminLang()) => DICT[key][lang] ?? DICT[key].ru;

/** Для проверок: все ключи есть на всех языках */
export const ADMIN_DICT = DICT;
