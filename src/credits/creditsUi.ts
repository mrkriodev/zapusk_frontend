import type { CapabilityFeatures } from "../types/apiTypes/CapabilityTypes";
import type { CreditEntry, CreditLedgerItem, CreditLotKind, CreditsInsufficient } from "../types/apiTypes/CreditsTypes";
import { getLocale, t } from "../i18n/i18n";

/** Раздел «Кредиты» в профиле — только при features.credits_visible (= CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE)
 *  и visible в /credits/balance (credits_ledger.md, раздел 5). Старый сервер без поля — раздела нет. */
export const creditsSectionEnabled = (features: CapabilityFeatures | null | undefined) => features?.credits_visible === true;

/** Суммы — numeric(14,3): у генерации целые, у диалога по токенам (позже) дробные */
export const formatAmount = (value: number) => value.toLocaleString(getLocale(), { maximumFractionDigits: 3 });
export const signedAmount = (value: number) => (value > 0 ? `+${formatAmount(value)}` : value < 0 ? `−${formatAmount(-value)}` : "0");

const ENTRY: Record<CreditEntry, string> = {
  grant: "Начисление",
  reserve: "Резерв",
  charge: "Списание",
  release: "Возврат резерва",
  expire: "Сгорание",
  adjust: "Корректировка",
};
export const entryLabel = (entry: CreditEntry) => t(ENTRY[entry] ?? entry);

const KIND: Record<CreditLotKind, string> = {
  bonus: "Бонус",
  promo: "Промокод",
  subscription: "Подписка",
  pack: "Пакет",
  adjust: "Корректировка",
};
export const lotKindLabel = (kind: CreditLotKind) => t(KIND[kind] ?? kind);

const OPERATION: Record<string, string> = {
  "generation.assembly": "Генерация сборки",
  "generation.component": "Генерация детали",
};
export const operationLabel = (operation: string | null | undefined) =>
  operation ? (OPERATION[operation] ? t(OPERATION[operation]) : operation) : null;

/** Списание по факту: charge хранит 0, факт — в resources.fact */
export const chargeFact = (item: CreditLedgerItem) => (item.entry === "charge" ? item.resources?.fact ?? null : null);

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(getLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" });

type Detail = Partial<Omit<CreditsInsufficient, "code">> & { code?: string };

/** Ошибка запуска по кредитам (5.4). 402 credits_insufficient показываем только при features.credits_enforced
 *  (без ENFORCE сервер его и не шлёт); покупки пока нет — текст без кнопки. 503 credits_unavailable — сбой учёта. */
export function creditsErrorText(error: unknown, features: CapabilityFeatures | null | undefined): string | null {
  const e = error as { status?: unknown; data?: { detail?: Detail } } | null;
  const d = e?.data?.detail;
  if (!d || typeof d !== "object") return null;
  if (e?.status === 402 && d.code === "credits_insufficient" && features?.credits_enforced === true) {
    if (typeof d.required === "number" && typeof d.available === "number") {
      return t("Не хватает кредитов: для запуска нужно {required}, доступно {available}. Генерация не запущена, лимит тарифа не израсходован.",
        { required: formatAmount(d.required), available: formatAmount(d.available) });
    }
    return t("Не хватает кредитов для запуска. Генерация не запущена, лимит тарифа не израсходован.");
  }
  if (e?.status === 503 && d.code === "credits_unavailable") {
    return t("Учёт кредитов временно недоступен. Генерация не запущена — попробуйте ещё раз через минуту.");
  }
  return null;
}

/** Один запуск в журнале (5.1): резерв, списание и возврат с общим job_id и режимом. Сервер пишет charge с amount = 0
 *  и факт в resources.fact; пользователю важен итог — «−факт из резерва», а пара резерв/возврат — подробности. */
export type LedgerRun<T> = {
  key: string;
  items: T[];
  /** charged — списано по факту; held — резерв ещё стоит; released — резерв возвращён целиком (упало, отменено);
   *  partial — загружена не вся группа (страница оборвалась до резерва), вывода не делаем */
  state: "charged" | "held" | "released" | "partial";
  /** Итог для показа: −факт, −резерв (held), 0 (released); у partial не показывается */
  amount: number;
  reserved: number;
  released: number;
  head: T;
};
export type LedgerRow<T> = { type: "entry"; item: T } | { type: "run"; run: LedgerRun<T> };

type RunItem = { id: number; entry: CreditEntry; amount: number; mode: string; job_id: string | null; resources?: { fact?: number | null } | null };
const RUN_ENTRIES: CreditEntry[] = ["reserve", "charge", "release"];

/** Группирует записи загруженных страниц по запуску; порядок — по самой новой записи запуска. Запуск, разрезанный
 *  границей страницы, — partial до «Показать ещё», потом склеивается. */
export function groupLedger<T extends RunItem>(items: T[]): LedgerRow<T>[] {
  const rows: LedgerRow<T>[] = [];
  const runs = new Map<string, LedgerRun<T>>();
  for (const item of items) {
    if (!item.job_id || !RUN_ENTRIES.includes(item.entry)) {
      rows.push({ type: "entry", item });
      continue;
    }
    const key = `${item.mode}:${item.job_id}`;
    let run = runs.get(key);
    if (!run) {
      run = { key, items: [], state: "held", amount: 0, reserved: 0, released: 0, head: item };
      runs.set(key, run);
      rows.push({ type: "run", run });
    }
    run.items.push(item);
  }
  for (const run of runs.values()) {
    const charge = run.items.find((e) => e.entry === "charge");
    run.reserved = -run.items.filter((e) => e.entry === "reserve").reduce((s, e) => s + e.amount, 0);
    run.released = run.items.filter((e) => e.entry === "release").reduce((s, e) => s + e.amount, 0);
    run.head = charge ?? run.items[0];
    const hasReserve = run.items.some((e) => e.entry === "reserve");
    // Журнал идёт от новых к старым, резерв — самая ранняя запись запуска: пока он не загружен, группа может быть
    // без charge или без части возвратов (ревью #273: обрыв между charge и release давал «резерв возвращён целиком»).
    // Возврат без списания меньше резерва — тоже неполные данные: charge где-то не дошёл.
    if (!hasReserve || (!charge && run.released > 0 && run.released < run.reserved)) {
      run.state = "partial";
      run.amount = 0;
    } else if (charge) {
      run.state = "charged";
      const fact = charge.resources?.fact ?? (run.reserved ? run.reserved - run.released : null);
      run.amount = fact == null ? 0 : -fact;
    } else if (run.released > 0) {
      run.state = "released";
      run.amount = 0;
    } else {
      run.state = "held";
      run.amount = -run.reserved;
    }
  }
  return rows;
}
