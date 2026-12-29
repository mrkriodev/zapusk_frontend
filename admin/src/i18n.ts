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
  "nav.spravochnik_drafts": { ru: "Черновики Справочника", en: "Reference drafts", zh: "参考手册草稿" },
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
  // удаление пользователя (superadmin)
  "udel.button": { ru: "Удалить пользователя", en: "Delete user", zh: "删除用户" },
  "udel.title": { ru: "Удалить {email}?", en: "Delete {email}?", zh: "删除 {email}？" },
  "udel.intro": { ru: "Аккаунт и все данные пользователя будут удалены без возможности восстановления. Платёжные и юридические записи остаются по закону.", en: "The account and all user data will be deleted permanently. Payment and legal records are kept as required by law.", zh: "账户及全部用户数据将被永久删除。支付和法律记录依法保留。" },
  "udel.loading": { ru: "Считаем, что будет удалено…", en: "Calculating what will be deleted…", zh: "正在统计将删除的内容…" },
  "udel.removed": { ru: "Будет удалено", en: "Will be deleted", zh: "将被删除" },
  "udel.kept": { ru: "Останется по закону", en: "Kept by law", zh: "依法保留" },
  "udel.blockers": { ru: "Удаление недоступно", en: "Deletion is not available", zh: "无法删除" },
  "udel.warnings": { ru: "Обратите внимание", en: "Please note", zh: "请注意" },
  "udel.c.conversations": { ru: "Объекты", en: "Objects", zh: "对象" },
  "udel.c.messages": { ru: "Сообщения", en: "Messages", zh: "消息" },
  "udel.c.model_versions": { ru: "Версии моделей", en: "Model versions", zh: "模型版本" },
  "udel.c.projects": { ru: "Проекты", en: "Projects", zh: "项目" },
  "udel.c.files": { ru: "Файлы в проектах", en: "Project files", zh: "项目文件" },
  "udel.c.project_memberships": { ru: "Участие в чужих проектах", en: "Memberships in other projects", zh: "参与他人项目" },
  "udel.c.objects_in_projects": { ru: "Объекты в проектах", en: "Objects in projects", zh: "项目中的对象" },
  "udel.c.ideas": { ru: "Идеи", en: "Ideas", zh: "创意" },
  "udel.c.listings": { ru: "Объявления Моделплейса", en: "Modelplace listings", zh: "模型市场发布" },
  "udel.c.purchase_requests": { ru: "Заявки Моделплейса", en: "Modelplace requests", zh: "模型市场申请" },
  "udel.c.org_memberships": { ru: "Членство в организациях", en: "Organization memberships", zh: "组织成员身份" },
  "udel.c.factory_applications": { ru: "Черновики заявок Фабрики", en: "Factory application drafts", zh: "工厂申请草稿" },
  "udel.c.notifications": { ru: "Уведомления", en: "Notifications", zh: "通知" },
  "udel.c.emails": { ru: "Письма", en: "Emails", zh: "邮件" },
  "udel.c.credits": { ru: "Кредиты на счёте", en: "Credits on balance", zh: "账户积分" },
  "udel.k.payments": { ru: "Платежи (5 лет)", en: "Payments (5 years)", zh: "付款（5年）" },
  "udel.k.refunds": { ru: "Возвраты", en: "Refunds", zh: "退款" },
  "udel.k.receipts": { ru: "Чеки: ФД, ФП, сумма, дата (5 лет)", en: "Receipts: fiscal doc no., sign, amount, date (5 years)", zh: "收据：财务凭证号、签名、金额、日期（5年）" },
  "udel.k.offer_acceptances": { ru: "Акцепты оферты и согласия на автопродление (3 года)", en: "Offer acceptances and auto-renewal consents (3 years)", zh: "要约接受和自动续费同意（3年）" },
  "udel.k.legal_acceptances": { ru: "Журнал согласий (3 года)", en: "Consent log (3 years)", zh: "同意记录（3年）" },
  "udel.k.credit_ledger": { ru: "Журнал кредитов (без ПДн)", en: "Credit ledger (no personal data)", zh: "积分账本（无个人数据）" },
  "udel.k.audit_entries": { ru: "Журнал действий администраторов (3 года)", en: "Admin audit log (3 years)", zh: "管理员操作日志（3年）" },
  "udel.b.self_delete": { ru: "Нельзя удалить самого себя", en: "You cannot delete yourself", zh: "不能删除自己" },
  "udel.b.is_admin": { ru: "Пользователь — администратор платформы: сначала снимите роли", en: "The user is a platform administrator: remove the roles first", zh: "该用户是平台管理员：请先移除角色" },
  "udel.b.sole_org_owner": { ru: "Единственный владелец организации фабриканта: передайте владение или закройте организацию", en: "Sole owner of a manufacturer organization: transfer ownership or close the organization", zh: "制造商组织的唯一所有者：请转让所有权或关闭组织" },
  "udel.b.active_payment": { ru: "Есть платёж в обработке", en: "A payment is being processed", zh: "有正在处理的付款" },
  "udel.b.active_refund": { ru: "Есть возврат в работе", en: "A refund is in progress", zh: "有正在处理的退款" },
  "udel.b.refund_required": { ru: "Нужно вернуть {amount}: остаток купленных кредитов и неистёкший оплаченный период не сгорают.", en: "{amount} must be refunded: purchased credits and the unused paid period are not forfeited.", zh: "需退款 {amount}：已购积分余额和未到期的付费期不会作废。" },
  "udel.b.refund_link": { ru: "Перейти к возвратам", en: "Go to refunds", zh: "前往退款" },
  "udel.b.active_order": { ru: "Есть активные заявки Моделплейса", en: "There are active Modelplace requests", zh: "有进行中的模型市场申请" },
  "udel.b.team_owner_with_members": { ru: "Владелец команды с участниками", en: "Owner of a team with members", zh: "拥有成员的团队所有者" },
  "udel.b.agent_owner": { ru: "Ответственный за агента платформы", en: "Responsible for a platform agent", zh: "平台智能体负责人" },
  "udel.b.running_jobs": { ru: "Идут задания или резерв кредитов", en: "Jobs or credit reservations are running", zh: "有正在运行的任务或积分预留" },
  "udel.b.payment_records_need_migration": { ru: "Платёжные записи удалились бы вместе с аккаунтом: нужна миграция 055", en: "Payment records would be deleted with the account: migration 055 is required", zh: "支付记录将随账户一起删除：需要迁移 055" },
  "udel.w.credits_not_refunded": { ru: "Бесплатные и начисленные администратором кредиты не возвращаются", en: "Free and admin-granted credits are not refunded", zh: "免费积分和管理员发放的积分不予退还" },
  "udel.w.subscription_canceled": { ru: "Автопродление и подписка СБП будут отключены", en: "Auto-renewal and the SBP subscription will be turned off", zh: "自动续费和 SBP 订阅将被关闭" },
  "udel.w.handle_released_now": { ru: "@id освободится сразу: миграция 055 не применена", en: "The @id will be released immediately: migration 055 is not applied", zh: "@id 将立即释放：迁移 055 未应用" },
  "udel.w.notice_not_sent": { ru: "Письмо об удалении не будет отправлено: почта заблокирована", en: "The deletion email will not be sent: email is blocked", zh: "不会发送删除通知邮件：邮箱已被屏蔽" },
  "udel.basis": { ru: "Основание", en: "Basis", zh: "依据" },
  "udel.basis.user_request": { ru: "Запрос пользователя", en: "User request", zh: "用户请求" },
  "udel.basis.rules_violation": { ru: "Нарушение правил", en: "Rules violation", zh: "违反规则" },
  "udel.basis.warn": { ru: "Порядок расчётов при удалении за нарушение правил согласуйте с юристом", en: "Agree the settlement procedure for deletion due to a rules violation with the lawyer", zh: "因违反规则删除时的结算方式请与律师协商" },
  "udel.reason": { ru: "Причина (обязательно)", en: "Reason (required)", zh: "原因（必填）" },
  "udel.reason.hint": { ru: "От 3 до 500 символов. Пишется в журнал действий администраторов.", en: "3 to 500 characters. Saved to the admin audit log.", zh: "3 至 500 个字符。记录到管理员操作日志。" },
  "udel.reason.placeholder": { ru: "Например: обращение в поддержку №123", en: "For example: support ticket #123", zh: "例如：客服工单 #123" },
  "udel.email": { ru: "Введите e-mail пользователя для подтверждения", en: "Type the user's email to confirm", zh: "输入用户邮箱以确认" },
  "udel.email.placeholder": { ru: "Введите e-mail пользователя", en: "Type the user's e-mail", zh: "输入用户的邮箱" },
  "udel.totp": { ru: "Код 2FA", en: "2FA code", zh: "2FA 验证码" },
  "udel.totp.hint": { ru: "6 цифр из приложения-аутентификатора", en: "6 digits from the authenticator app", zh: "身份验证器应用中的 6 位数字" },
  "udel.cancel": { ru: "Отмена", en: "Cancel", zh: "取消" },
  "udel.confirm": { ru: "Удалить навсегда", en: "Delete permanently", zh: "永久删除" },
  "udel.busy": { ru: "Удаляем…", en: "Deleting…", zh: "正在删除…" },
  "udel.err.reason": { ru: "Укажите причину: от 3 до 500 символов", en: "Enter a reason: 3 to 500 characters", zh: "请填写原因：3 至 500 个字符" },
  "udel.err.email": { ru: "E-mail не совпадает с почтой пользователя", en: "The email does not match the user's email", zh: "邮箱与用户邮箱不一致" },
  "udel.err.totp": { ru: "Введите 6-значный код из приложения 2FA", en: "Enter the 6-digit code from the 2FA app", zh: "请输入 2FA 应用中的 6 位验证码" },
  "udel.err.totp_invalid": { ru: "Неверный код подтверждения", en: "Invalid confirmation code", zh: "验证码错误" },
  "udel.done": { ru: "Пользователь {email} удалён.", en: "User {email} has been deleted.", zh: "用户 {email} 已删除。" },
  "udel.done.mail": { ru: "Письмо об удалении поставлено в очередь.", en: "The deletion email has been queued.", zh: "删除通知邮件已加入发送队列。" },
  "udel.hidden": { ru: "Удаление пользователя доступно только суперадмину", en: "Only a superadmin can delete users", zh: "只有超级管理员可以删除用户" },
  // удаление идеи (superadmin, support)
  "idel.button": { ru: "Удалить", en: "Delete", zh: "删除" },
  "idel.title": { ru: "Удалить идею №{n}?", en: "Delete idea #{n}?", zh: "删除第{n}号创意？" },
  "idel.intro": { ru: "Идея удаляется без возможности восстановления и пропадает из «Моих идей» автора. В журнал попадут номер, заголовок, автор и причина — без текста идеи.", en: "The idea is deleted permanently and disappears from the author's \u201cMy ideas\u201d. The audit log keeps the number, title, author and reason, without the idea text.", zh: "创意将被永久删除，并从作者的“我的创意”中消失。日志仅记录编号、标题、作者和原因，不含创意正文。" },
  "idel.removed": { ru: "Будет удалено", en: "Will be deleted", zh: "将被删除" },
  "idel.c.idea": { ru: "Идея и её описание", en: "The idea and its description", zh: "创意及其描述" },
  "idel.c.replies": { ru: "Ответы автору", en: "Replies to the author", zh: "给作者的回复" },
  "idel.c.notes": { ru: "Заметки", en: "Notes", zh: "备注" },
  "idel.c.history": { ru: "События истории", en: "History events", zh: "历史事件" },
  "idel.c.triage": { ru: "Разборы агентом", en: "Agent triage runs", zh: "智能体分析" },
  "idel.c.attachment": { ru: "Вложение", en: "Attachment", zh: "附件" },
  "idel.c.notifications": { ru: "Уведомления автора по этой идее", en: "Author's notifications about this idea", zh: "作者关于此创意的通知" },
  "idel.merged": { ru: "Объединённые с ней идеи ({n}) останутся, но потеряют ссылку на эту идею.", en: "Ideas merged into it ({n}) stay but lose the link to this idea.", zh: "与其合并的创意（{n}）将保留，但不再链接到此创意。" },
  "idel.no2fa": { ru: "Включите 2FA: выйдите из админки и войдите снова — при входе появится настройка приложения-аутентификатора. Без 2FA удалить идею нельзя.", en: "Turn on 2FA: sign out of the admin panel and sign in again to set up an authenticator app. You cannot delete an idea without 2FA.", zh: "请启用 2FA：退出管理后台并重新登录，即可设置身份验证器应用。未启用 2FA 无法删除创意。" },
  "idel.done": { ru: "Идея №{n} удалена.", en: "Idea #{n} has been deleted.", zh: "第{n}号创意已删除。" },
  "idel.err.triage": { ru: "Идёт разбор агентом. Подождите пару минут и повторите.", en: "The agent is analysing the idea. Wait a couple of minutes and try again.", zh: "智能体正在分析此创意，请稍候几分钟再试。" },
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

/** t с подстановкой {name} */
export const tf = (key: AdminKey, vars: Record<string, string | number>, lang: AdminLang = adminLang()) =>
  t(key, lang).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

export const hasKey = (key: string): key is AdminKey => key in DICT;

/** Для проверок: все ключи есть на всех языках */
export const ADMIN_DICT = DICT;
