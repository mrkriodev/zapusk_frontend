import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDownToLine, Coins } from "lucide-react";
import { skipToken } from "@reduxjs/toolkit/query";
import { useGetCapabilitiesQuery } from "../../../api/repository/FemApi";
import { useGetCreditBalanceQuery, useLazyDownloadCreditLedgerQuery, useLazyGetCreditLedgerQuery } from "../../../api/repository/CreditsApi";
import type { CreditLedgerItem } from "../../../types/apiTypes/CreditsTypes";
import {
  chargeFact, creditsSectionEnabled, groupLedger, type LedgerRun, entryLabel, formatAmount, formatDate, formatDateTime, lotKindLabel, operationLabel, signedAmount,
} from "../../../credits/creditsUi";
import { t } from "../../../i18n/i18n";

// Кредиты в профиле (ТЗ 9.2, credits_ledger.md раздел 5): баланс по видам партий, резерв, журнал с CSV.
// Раздел — только при features.credits_visible и balance.visible; баланса в шапке нет (решение 15.12).
// Журнал грузится по кнопке; пользователь видит только записи live своего счёта, участник «Бюро» — свои.
const chip = "rounded-full bg-panel-2 px-2.5 py-0.5 text-xs font-medium text-ink-2";
const button = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";
const PAGE = 20;

const saveBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export default function CreditsBlock() {
  const features = useGetCapabilitiesQuery().data?.features;
  const enabled = creditsSectionEnabled(features);
  const { data: balance } = useGetCreditBalanceQuery(enabled ? undefined : skipToken);
  if (!enabled || !balance?.visible || !balance.ledger_enabled) return null;

  const team = balance.account?.kind === "team";
  return (
    <section id="credits" aria-labelledby="credits-title" data-testid="profile-credits" className="mt-4 rounded-3xl bg-panel p-5 ring-1 ring-line/70 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel-2 text-ink-2"><Coins className="h-4 w-4" strokeWidth={1.8} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="credits-title" className="text-base font-medium text-ink">{t("Кредиты")}</h2>
          <p className="text-xs text-muted">{team ? t("Общий счёт команды «Бюро»") : t("Личный счёт")}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!balance.enforced && <span className={chip} data-testid="credits-not-enforced">{t("Пока не списываются")}</span>}
          {balance.price_list?.status === "draft" && <span className={chip}>{t("Цены предварительные")}</span>}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-2xl bg-card px-4 py-3 ring-1 ring-line/60">
          <dt className="text-xs text-muted">{t("Доступно")}</dt>
          <dd data-testid="credits-available" className="mt-0.5 text-xl font-medium tabular-nums text-ink">{formatAmount(balance.available)}</dd>
        </div>
        <div className="rounded-2xl bg-card px-4 py-3 ring-1 ring-line/60">
          <dt className="text-xs text-muted">{t("В резерве")}</dt>
          <dd data-testid="credits-held" className="mt-0.5 text-xl font-medium tabular-nums text-ink-2">{formatAmount(balance.held)}</dd>
        </div>
      </dl>
      {balance.held > 0 && <p className="mt-2 text-xs text-muted">{t("Резерв ставится на время генерации; неизрасходованное возвращается после неё.")}</p>}

      {balance.by_kind.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={t("По видам")}>
          {balance.by_kind.map((k) => (
            <li key={k.kind} className="rounded-xl bg-card px-3 py-1.5 text-xs text-ink-2 ring-1 ring-line/60">
              <span className="font-medium text-ink">{lotKindLabel(k.kind)}</span>: {formatAmount(k.available)}
              {k.nearest_expiry && <span className="text-muted"> · {t("сгорит {date}", { date: formatDate(k.nearest_expiry) })}</span>}
            </li>
          ))}
        </ul>
      )}

      <CreditsLedger />
    </section>
  );
}

function CreditsLedger() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CreditLedgerItem[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [load, ledger] = useLazyGetCreditLedgerQuery();
  const [download, csv] = useLazyDownloadCreditLedgerQuery();
  const openChat = (id: string) => navigate("/lab", { state: { chatId: id } });

  const fetchPage = async (before?: number) => {
    setError(false);
    try {
      const page = await load({ limit: PAGE, ...(before ? { before_id: before } : {}) }).unwrap();
      setItems((prev) => (before ? [...prev, ...page.items] : page.items));
      setNext(page.next_before_id);
    } catch {
      setError(true);
    }
  };
  const toggle = () => {
    // первая страница — при первом открытии
    if (!open && items.length === 0) void fetchPage();
    setOpen((v) => !v);
  };

  const saveCsv = async () => {
    try {
      const file = await download({}).unwrap();
      saveBlob(file.blob, file.fileName ?? "credits_ledger.csv");
    } catch {
      setError(true);
    }
  };

  return (
    <div className="mt-5 border-t border-line/70 pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium text-ink">{t("Журнал кредитов")}</h3>
        {open && (
          <button type="button" onClick={() => void saveCsv()} disabled={csv.isFetching} className={button} data-testid="credits-csv">
            <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />{t("Скачать CSV")}
          </button>
        )}
        <button type="button" aria-expanded={open} aria-controls="credits-ledger" onClick={toggle} className={button} data-testid="credits-ledger-toggle">
          {open ? t("Скрыть") : t("Показать журнал")}
        </button>
      </div>

      {open && (
        <div id="credits-ledger" className="mt-3">
          {error && <p role="alert" className="mb-2 text-sm text-danger">{t("Не удалось загрузить журнал. Попробуйте ещё раз.")}</p>}
          {!error && ledger.isFetching && items.length === 0 && <p className="text-sm text-muted">{t("Загрузка…")}</p>}
          {!ledger.isFetching && !error && items.length === 0 && <p className="text-sm text-muted">{t("Записей пока нет.")}</p>}
          {items.length > 0 && (
            <ul data-testid="credits-ledger" className="divide-y divide-line/60 overflow-hidden rounded-2xl bg-card ring-1 ring-line/60">
              {groupLedger(items).map((row) =>
                row.type === "run" ? (
                  <RunRow key={row.run.key} run={row.run} more={next != null} onOpen={openChat} />
                ) : (
                  <LedgerRow key={row.item.id} item={row.item} onOpen={openChat} />
                ),
              )}
            </ul>
          )}
          {next != null && (
            <button type="button" onClick={() => void fetchPage(next)} disabled={ledger.isFetching} className={`${button} mt-3`} data-testid="credits-more">
              {t("Показать ещё")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LedgerRow({ item, onOpen }: { item: CreditLedgerItem; onOpen: (conversationId: string) => void }) {
  const fact = chargeFact(item);
  const operation = operationLabel(item.operation);
  const tone = item.amount > 0 ? "text-success" : item.amount < 0 ? "text-ink" : "text-muted";
  return (
    <li className="flex items-start gap-3 px-4 py-2.5 text-sm" data-entry={item.entry}>
      <div className="min-w-0 flex-1">
        <p className="text-ink">
          {entryLabel(item.entry)}
          {item.lot_kind && item.entry === "grant" && <span className="text-muted"> · {lotKindLabel(item.lot_kind)}</span>}
          {operation && <span className="text-muted"> · {operation}</span>}
        </p>
        <p className="text-xs text-muted">
          <time dateTime={item.at}>{formatDateTime(item.at)}</time>
          {fact != null && <> · {t("по факту {n}", { n: formatAmount(fact) })}</>}
          {item.note && item.entry !== "charge" && <> · <span className="break-words">{item.note}</span></>}
          {item.conversation_id && (
            <> · <button type="button" onClick={() => onOpen(item.conversation_id as string)} className="text-accent-text underline-offset-2 hover:underline">{t("Открыть диалог")}</button></>
          )}
        </p>
      </div>
      <span className={`shrink-0 font-medium tabular-nums ${tone}`}>{signedAmount(item.amount)}</span>
    </li>
  );
}

/** Запуск одной строкой: «Генерация сборки −3 000, из резерва 15 000»; резерв, списание и возврат — в подробностях, серым */
function RunRow({ run, more, onOpen }: { run: LedgerRun<CreditLedgerItem>; more: boolean; onOpen: (conversationId: string) => void }) {
  const [open, setOpen] = useState(false);
  const { head } = run;
  const conversation = run.items.find((e) => e.conversation_id)?.conversation_id ?? null;
  const note = run.items.find((e) => e.entry === "release" && e.note)?.note;
  const status =
    run.state === "partial"
      ? more
        ? t("неполные данные — загрузите ещё")
        : t("неполные данные")
      : run.state === "charged"
      ? t("из резерва {n}", { n: formatAmount(run.reserved) })
      : run.state === "held"
        ? t("в резерве — генерация идёт")
        : (note ?? t("резерв возвращён"));
  const id = `credits-run-${run.key}`;
  return (
    <li className="px-4 py-2.5 text-sm" data-entry="run" data-state={run.state}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-ink">{operationLabel(head.operation) ?? t("Запуск")}</p>
          <p className="text-xs text-muted">
            <time dateTime={head.at}>{formatDateTime(head.at)}</time> · <span className="break-words">{status}</span>
            {conversation && (
              <> · <button type="button" onClick={() => onOpen(conversation)} className="text-accent-text underline-offset-2 hover:underline">{t("Открыть диалог")}</button></>
            )}
            {" · "}
            <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="text-accent-text underline-offset-2 hover:underline">
              {open ? t("Скрыть записи") : t("Записи запуска")}
            </button>
          </p>
        </div>
        <span className={`shrink-0 font-medium tabular-nums ${run.state === "charged" ? "text-ink" : "text-muted"}`} data-testid="credits-run-amount">
          {run.state === "partial" ? "—" : signedAmount(run.amount)}
        </span>
      </div>
      {open && (
        <ul id={id} className="mt-2 space-y-1 border-s-2 border-line/70 ps-3 text-xs text-muted" data-testid="credits-run-details">
          {[...run.items].reverse().map((e) => {
            const fact = chargeFact(e);
            return (
              <li key={e.id} className="flex gap-3" data-entry={e.entry}>
                <span className="min-w-0 flex-1">
                  {entryLabel(e.entry)} · <time dateTime={e.at}>{formatDateTime(e.at)}</time>
                </span>
                <span className="shrink-0 tabular-nums">
                  {fact != null ? t("по факту {n}", { n: formatAmount(fact) }) : e.amount > 0 ? formatAmount(e.amount) : signedAmount(e.amount)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
