import { t } from "../i18n/i18n";
import { compact, fmt, plural, rub as rubText, type Forms } from "./format";

import type { PricingPlan } from "./catalog";
import { seatTokens } from "./bureau";

/** Сумма с неразрывными пробелами: «19 900 ₽» не переносится по строкам */
const rub = (n: number) => rubText(n).replace(/ /g, "\u00a0");

/**
 * Вопросы и ответы страницы /pricing. Все числа — из каталога тарифов (src/pricing/catalog.ts через mergePricing),
 * в тексте их не пишем. Те же строки уходят в JSON-LD FAQPage — ответы на странице и в разметке совпадают.
 */
export type FaqItem = { id: string; q: string; a: string };

const GEN: Forms = ["{n} генерация", "{n} генерации", "{n} генераций"];
const MONTHS: Forms = ["{n} месяца", "{n} месяцев", "{n} месяцев"];
const MONTHS_NOM: Forms = ["{n} месяц", "{n} месяца", "{n} месяцев"];
const SEATS: Forms = ["{n} место", "{n} места", "{n} мест"];

export function pricingFaq(plans: PricingPlan[]): FaqItem[] {
  const by = (id: string) => plans.find((p) => p.id === id);
  const free = by("free");
  const pro = by("pro");
  const year = by("pro_year");
  const bureau = by("bureau");
  const out: FaqItem[] = [];

  out.push({
    id: "generation",
    q: t("Что такое генерация?"),
    a: t("Генерация — построение CAD-модели детали по спецификации, которую вы собрали с ИИ-инженером в Лаборатории: кнопка «Сгенерировать». Тарифы различаются числом генераций за период. Ответы ИИ-инженера в чате считаются отдельно — в токенах ИИ-инженера."),
  });

  if (free) {
    const parts: string[] = [];
    if (free.welcome_generations) parts.push(t("{gens} при регистрации", { gens: plural(free.welcome_generations, GEN) }));
    if (free.generations) parts.push(t("затем {gens} в месяц", { gens: plural(free.generations, GEN) }));
    if (free.llm_tokens) parts.push(t("{n} токенов ИИ-инженера в месяц", { n: compact(free.llm_tokens) }));
    const download = free.download_included
      ? t("Скачивание STL/STEP включено.")
      : free.download_price_rub
        ? t("Модель можно смотреть в Студии, скачивание STL/STEP — за отдельную плату.")
        : t("Модель можно смотреть в Студии, без скачивания.");
    out.push({
      id: "free",
      q: t("Что даёт тариф FREE?"),
      a: `${t("FREE — бесплатный тариф: {list}.", { list: parts.join(", ") })} ${download}`,
    });
  }

  if (free?.download_price_rub) {
    out.push({
      id: "download",
      q: t("Сколько стоит скачать модель на FREE?"),
      a: t("Скачивание версии модели в STL/STEP на тарифе FREE стоит {price}, повторное скачивание той же версии бесплатно. На платных тарифах скачивание входит в тариф.", { price: rub(free.download_price_rub) }),
    });
  }

  const pack = plans.find((p) => p.pack)?.pack;
  if (pack) {
    const ownerTitles = plans.filter((p) => p.pack && !p.variant_of).map((p) => t(p.title));
    const ownerCount = ownerTitles.length;
    const owners = ownerTitles.join(", ");
    out.push({
      id: "pack",
      q: t("Что такое пакет генераций?"),
      a: `${t(ownerCount > 1 ? "Пакет — {gens} за {price} сверх лимита тарифа, доступен на тарифах {plans}." : "Пакет — {gens} за {price} сверх лимита тарифа, доступен на тарифе {plans}.", { gens: plural(pack.generations, GEN), price: rub(pack.price_rub), plans: owners })}${pack.validity_months ? ` ${t("Пакет действует {months} с даты оплаты.", { months: plural(pack.validity_months, MONTHS_NOM) })}` : ""}`,
    });
  }

  if (year && pro) {
    const months = year.year_months_price ? ` ${t("Это год по цене {m}.", { m: plural(year.year_months_price, MONTHS) })}` : "";
    const renew = year.auto_renew === false ? t("Нет, годовой PRO не продлевается автоматически.") : t("Годовой PRO продлевается по правилам тарифа.");
    out.push({
      id: "year",
      q: t("Продлевается ли годовой PRO автоматически?"),
      a: `${renew} ${t("PRO на год стоит {price} за {days} дней, лимиты те же, что у PRO на 30 дней, и обновляются каждые 30 дней.", { price: rub(year.price_rub), days: fmt(year.period_days ?? 360) })}${months}`,
    });
  }

  if (bureau?.seats) {
    const extras: string[] = [];
    if (bureau.team_files) extras.push(bureau.team_files_ready ? t("общие «Мои файлы» команды") : t("общие «Мои файлы» команды (скоро)"));
    if (bureau.priority_queue) extras.push(t("приоритетная очередь генерации"));
    // Общая квота команды (п. 9.4 оферты); без team_quota (старый ответ сервера) — лимиты на место
    const quota = !bureau.generations ? ""
      : bureau.team_quota
        ? ` ${bureau.llm_tokens
          ? t("Генерации и токены ИИ-инженера — общая квота команды: {gens} и {tokens} токенов за 30 дней на все места, расход всех мест суммируется.", { gens: plural(bureau.generations, GEN), tokens: compact(bureau.llm_tokens) })
          : t("Генерации — общая квота команды: {gens} за 30 дней на все места.", { gens: plural(bureau.generations, GEN) })}`
        : ` ${t("Лимиты считаются на место: {gens} за 30 дней.", { gens: plural(bureau.generations, GEN) })}`;
    const sa = bureau.seat_addon;
    const saVars = sa ? { price: rub(sa.price_rub), days: String(sa.period_days), gens: plural(sa.generations, GEN) } : undefined;
    const saTokens = sa ? seatTokens(sa) : null;
    const seat = sa && saVars
      ? ` ${saTokens
        ? t("Дополнительное место — {price} за {days} дней, оно добавляет {gens} и {tokens} токенов ИИ-инженера к квоте команды.", { ...saVars, tokens: compact(saTokens) })
        : t("Дополнительное место — {price} за {days} дней, оно добавляет {gens} к квоте.", saVars)} ${t("Место, купленное в середине периода, оплачивается пропорционально оставшимся дням, включая день подключения: {price} × дни / {days}, дальше продлевается по полной цене.", saVars)}`
      : "";
    const business = bureau.business_only ? ` ${t("Тариф доступен только организациям и ИП.")}` : "";
    out.push({
      id: "bureau",
      q: t("Сколько мест в тарифе «Бюро»?"),
      a: `${t("«Бюро» — тариф для команды: {seats}.", { seats: plural(bureau.seats, SEATS) })}${quota}${seat}${business}${extras.length ? ` ${t("Также: {list}.", { list: extras.join(", ") })}` : ""}`,
    });
  }

  return out;
}
