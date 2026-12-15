import { useState } from "react";
import { ArrowDownToLine } from "lucide-react";
import { api, buildPath, downloadFile } from "../../api";
import { fmtDateTime, fmtDuration, fmtNum } from "../../format";
import {
  ENTRY_LABEL, OPERATION_LABEL, creditErrorText, credits, groupLedger, signed, type LedgerRun,
  type AdminCreditLedgerArgs, type AdminCreditLedgerItem, type AdminCreditLedgerPage, type AdminCreditResources, type CreditEntry, type CreditMode,
} from "../../credits";
import { useApi } from "../../useApi";
import { selectCls } from "../../components/selectCls";
import { Button, Card, Empty, ErrorBox, KV, PageHeader, Spinner, Table, inputCls, td } from "../../components/ui";
import { CreditsTabs, LedgerOff, ModeBadge } from "./common";

const PAGE = 50;
type Filters = { account_id: string; mode: "" | CreditMode; entry: "" | CreditEntry };

/** Замеры факта (4.4) — админке видны токены модели и ставки расчёта */
function Resources({ r }: { r: AdminCreditResources }) {
  const items: [string, string][] = [];
  if (r.wall_s != null || r.duration_s != null) items.push(["Время (стена)", fmtDuration(r.wall_s ?? r.duration_s)]);
  if (r.queue_s != null) items.push(["Очередь", fmtDuration(r.queue_s)]);
  if (r.cpu_s != null) items.push(["CPU", `${fmtNum(Math.round(r.cpu_s))} с${r.cores ? ` · ${r.cores} ядер` : ""}${r.cpu_basis === "none" ? " · без замера" : ""}`]);
  if (r.cpu_core_h != null) items.push(["Ядро·ч", String(r.cpu_core_h)]);
  if (r.gpu_h) items.push(["GPU·ч", String(r.gpu_h)]);
  if (r.llm) items.push(["Токены модели", `${fmtNum(r.llm.in)} вх. / ${fmtNum(r.llm.out)} вых.${r.llm.cached ? ` · кэш ${fmtNum(r.llm.cached)}` : ""} · вызовов ${fmtNum(r.llm.calls)}`]);
  if (r.llm?.by_model) items.push(["Модели", Object.keys(r.llm.by_model).join(", ")]);
  if (r.parts != null) items.push(["Деталей", fmtNum(r.parts)]);
  if (r.fem?.level2) items.push(["МКЭ", `уровень 2${r.fem.level2_job_id ? ` · ${r.fem.level2_job_id}` : ""}`]);
  if (r.calc?.cost != null) items.push(["Себестоимость (4.2)", `${credits(r.calc.cost)}${r.calc.min != null ? ` · нижняя граница ${credits(r.calc.min)}` : ""}`]);
  if (r.calc?.rates) items.push(["Ставки", Object.entries(r.calc.rates).map(([k, v]) => `${k} ${v}`).join(" · ")]);
  if (r.fact != null) items.push(["Списано по факту", credits(r.fact)]);
  if (r.overrun) items.push(["Сверх резерва", credits(r.overrun)]);
  return <KV items={items} />;
}

function Row({ e }: { e: AdminCreditLedgerItem }) {
  const [open, setOpen] = useState(false);
  const tone = e.amount > 0 ? "text-success" : e.amount < 0 ? "text-ink" : "text-muted";
  return (
    <>
      <tr className={e.mode === "shadow" ? "bg-warning-soft/30" : undefined} data-mode={e.mode}>
        <td className={`${td} tabular text-muted`}>{e.id}</td>
        <td className={`${td} whitespace-nowrap`}>{fmtDateTime(e.at)}</td>
        <td className={`${td} font-mono text-xs`}>{e.account_id}</td>
        <td className={td}>
          <div className="flex flex-wrap items-center gap-1.5">
            {ENTRY_LABEL[e.entry] ?? e.entry}
            <ModeBadge mode={e.mode} />
          </div>
          {e.operation && <p className="text-xs text-muted">{OPERATION_LABEL[e.operation] ?? e.operation}</p>}
        </td>
        <td className={`${td} tabular whitespace-nowrap text-right font-medium ${tone}`}>{signed(e.amount)}</td>
        <td className={`${td} text-xs text-ink-2`}>
          {e.actor_owner && <p className="font-mono">{e.actor_owner}</p>}
          {e.job_id && <p className="font-mono text-muted">{e.job_id}</p>}
        </td>
        <td className={`${td} max-w-[18rem] break-words text-xs text-ink-2`}>
          {e.note}
          {e.resources && (
            <div className="mt-1">
              <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                {open ? "Скрыть замеры" : "Замеры"}
              </Button>
            </div>
          )}
        </td>
      </tr>
      {open && e.resources && (
        <tr>
          <td colSpan={7} className="bg-panel-2/50 px-4 py-3">
            <Resources r={e.resources} />
          </td>
        </tr>
      )}
    </>
  );
}

/** Запуск одной строкой: резерв, списание и возврат одного job_id; итог — −факт «из резерва». Записи и замеры — по кнопке */
function RunRow({ run, more }: { run: LedgerRun<AdminCreditLedgerItem>; more: boolean }) {
  const [open, setOpen] = useState(false);
  const { head } = run;
  const shadow = head.mode === "shadow";
  const charge = run.items.find((e) => e.entry === "charge");
  const note = run.items.find((e) => e.entry === "release" && e.note)?.note;
  const status =
    run.state === "partial"
      ? `неполные данные${more ? " — загрузите ещё" : ""}: в журнале нет резерва запуска, итог не считаем`
      : run.state === "charged"
      ? `из резерва ${credits(run.reserved)}${run.released ? `, возвращено ${credits(run.released)}` : ""}`
      : run.state === "held"
        ? `в резерве ${credits(run.reserved)} — генерация идёт`
        : `резерв ${credits(run.reserved || run.released)} возвращён${note ? `: ${note}` : ""}`;
  const tone = run.state !== "charged" || shadow ? "text-muted" : "text-ink";
  return (
    <>
      <tr className={shadow ? "bg-warning-soft/30" : undefined} data-mode={head.mode} data-run={run.state}>
        <td className={`${td} tabular text-muted`}>{head.id}</td>
        <td className={`${td} whitespace-nowrap`}>{fmtDateTime(head.at)}</td>
        <td className={`${td} font-mono text-xs`}>{head.account_id}</td>
        <td className={td}>
          <div className="flex flex-wrap items-center gap-1.5">
            {(head.operation && OPERATION_LABEL[head.operation]) ?? head.operation ?? "Запуск"}
            <ModeBadge mode={head.mode} />
          </div>
          <p className="text-xs text-muted">{run.items.map((e) => ENTRY_LABEL[e.entry].toLowerCase()).reverse().join(", ")}</p>
        </td>
        <td className={`${td} tabular whitespace-nowrap text-right font-medium ${tone}`}>
          {run.state === "partial" ? "—" : signed(run.amount)}
          {shadow && run.state === "charged" && <p className="text-xs font-normal">не списано</p>}
        </td>
        <td className={`${td} text-xs text-ink-2`}>
          {head.actor_owner && <p className="font-mono">{head.actor_owner}</p>}
          {head.job_id && <p className="font-mono text-muted">{head.job_id}</p>}
        </td>
        <td className={`${td} max-w-[18rem] break-words text-xs text-ink-2`}>
          {status}
          <div className="mt-1">
            <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? "Скрыть" : charge?.resources ? "Записи и замеры" : "Записи"}
            </Button>
          </div>
        </td>
      </tr>
      {open && (
        <tr data-run-details>
          <td colSpan={7} className="bg-panel-2/50 px-4 py-3">
            {/* На телефоне таблица прокручена к кнопке справа — подробности держатся в видимой части */}
            <div className="sticky left-4 w-[min(100%,calc(100vw-4rem))]">
              <ul className="mb-3 space-y-1 text-xs text-muted">
                {[...run.items].reverse().map((e) => (
                  <li key={e.id} className="flex flex-wrap gap-x-3" data-entry={e.entry}>
                    <span className="tabular w-12">#{e.id}</span>
                    <span className="whitespace-nowrap">{fmtDateTime(e.at)}</span>
                    <span className="min-w-[8rem]">{ENTRY_LABEL[e.entry]}</span>
                    <span className="tabular">
                      {e.entry === "charge" && e.resources?.fact != null ? `по факту ${credits(e.resources.fact)} (в журнале 0)` : e.amount > 0 ? credits(e.amount) : signed(e.amount)}
                    </span>
                    {e.note && e.entry !== "charge" && <span className="break-words">{e.note}</span>}
                  </li>
                ))}
              </ul>
              {charge?.resources && <Resources r={charge.resources} />}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Журнал кредитов всех счетов (5.1): live и теневые записи, курсор before_id, CSV */
export default function Ledger() {
  const [filters, setFilters] = useState<Filters>({ account_id: "", mode: "", entry: "" });
  const [applied, setApplied] = useState<Filters>(filters);
  const [more, setMore] = useState<{ key: string; items: AdminCreditLedgerItem[]; next: number | null }>({ key: "", items: [], next: null });
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const query = (f: Filters): AdminCreditLedgerArgs => ({
    account_id: f.account_id.trim() || undefined,
    mode: f.mode || undefined,
    entry: f.entry || undefined,
  });
  const path = buildPath("/admin/credits/ledger", { ...query(applied), limit: PAGE });
  const first = useApi<AdminCreditLedgerPage>(path);
  const extra = more.key === path ? more : null;
  const items = [...(first.data?.items ?? []), ...(extra?.items ?? [])];
  const next = extra?.items.length ? extra.next : (first.data?.next_before_id ?? null);
  const enabled = first.data?.ledger_enabled !== false;
  const error = first.error ? creditErrorText(first.error) : moreError;

  const loadMore = async (before: number) => {
    setMoreBusy(true);
    setMoreError(null);
    try {
      const page = await api<AdminCreditLedgerPage>(buildPath("/admin/credits/ledger", { ...query(applied), limit: PAGE, before_id: before }));
      setMore({ key: path, items: [...(extra?.items ?? []), ...page.items], next: page.next_before_id });
    } catch (e) {
      setMoreError(creditErrorText(e));
    } finally {
      setMoreBusy(false);
    }
  };
  const reload = () => {
    setMore({ key: "", items: [], next: null });
    setMoreError(null);
    first.reload();
  };
  const loading = first.loading || moreBusy;

  const csv = () => {
    void downloadFile(buildPath("/admin/credits/ledger", { ...query(applied), format: "csv", limit: 200 }), "credits_ledger_admin.csv").catch((e) => setMoreError(creditErrorText(e)));
  };

  return (
    <>
      <PageHeader
        title="Кредиты"
        subtitle="Журнал всех счетов: начисления, резервы, списания и возвраты. Теневые записи — калибровка цен, баланс не меняют."
        actions={
          <Button onClick={csv} disabled={!enabled}>
            <ArrowDownToLine className="h-4 w-4" aria-hidden />
            CSV
          </Button>
        }
      />
      <CreditsTabs />
      {!enabled ? (
        <LedgerOff />
      ) : (
        <Card bodyClassName="" className="min-w-0">
          <form
            className="flex flex-wrap items-end gap-2 border-b border-line p-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              setApplied({ ...filters });
            }}
          >
            <label className="min-w-[12rem] flex-1 text-[13px] font-medium text-ink-2">
              Счёт
              <input aria-label="Счёт" className={`${inputCls} mt-1`} placeholder="account_id" value={filters.account_id} onChange={(ev) => setFilters({ ...filters, account_id: ev.target.value })} />
            </label>
            <select aria-label="Режим" className={selectCls} value={filters.mode} onChange={(ev) => setFilters({ ...filters, mode: ev.target.value as Filters["mode"] })}>
              <option value="">Все режимы</option>
              <option value="live">Только live</option>
              <option value="shadow">Только теневые</option>
            </select>
            <select aria-label="Тип записи" className={selectCls} value={filters.entry} onChange={(ev) => setFilters({ ...filters, entry: ev.target.value as Filters["entry"] })}>
              <option value="">Все записи</option>
              {(Object.keys(ENTRY_LABEL) as CreditEntry[]).map((k) => (
                <option key={k} value={k}>
                  {ENTRY_LABEL[k]}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary">
              Показать
            </Button>
          </form>
          {error && (
            <div className="p-4">
              <ErrorBox error={error} onRetry={reload} />
            </div>
          )}
          {loading && items.length === 0 && <Spinner />}
          {!loading && !error && items.length === 0 && <Empty>Записей нет.</Empty>}
          {items.length > 0 && (
            <Table head={["#", "Время", "Счёт", "Запись", "Сумма", "Кто · задание", "Примечание"]} minWidth={980}>
              {/* Фильтр по типу записи — показываем записи как есть, без группировки по запуску */}
              {(applied.entry ? items.map((item) => ({ type: "entry" as const, item })) : groupLedger(items)).map((row) =>
                row.type === "run" ? <RunRow key={row.run.key} run={row.run} more={next != null} /> : <Row key={row.item.id} e={row.item} />,
              )}
            </Table>
          )}
          {next != null && (
            <div className="border-t border-line p-3">
              <Button size="sm" onClick={() => void loadMore(next)} disabled={loading}>
                Показать ещё
              </Button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
