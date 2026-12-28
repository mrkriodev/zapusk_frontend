import { useMemo, useState } from "react";
import { AlertTriangle, Check, FileText, Pencil, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { t } from "../../../i18n/i18n";
import { errorDetail, useGetFactoryCatalogQuery } from "../../../api/repository/FactoryApi";
import { useConfirmFabFactMutation, useGetFabFactsQuery, useRejectFabFactMutation } from "../../../api/repository/FactoryAgentApi";
import type { Org } from "../../../types/apiTypes/FactoryTypes";
import type { Agent, AgentFact, FactType } from "../../../types/apiTypes/FactoryAgentTypes";
import { fmtDate } from "../util";
import { Btn, Chip, Dialog, Notice, Panel, Pill, Select, TextArea, TextInput } from "../ui";
import { FACT_STATUS, FACT_TYPE, FACT_TYPES_UI, agentCan, agentErrorText, canConfirmFact } from "./agent";
import { codeOptions, editLabel, editNumber, editableFields, factDetails, factTitle, fieldText, setFactCatalog, setPath } from "./factValue";

type Filter = "active" | "pending" | "conflicts" | "expired" | "rejected";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "active", label: "Действующие" },
  { id: "pending", label: "Требуют подтверждения" },
  { id: "conflicts", label: "Расхождения с паспортом" },
  { id: "expired", label: "Истёк срок" },
  { id: "rejected", label: "Отклонённые" },
];
const match = (f: AgentFact, flt: Filter) =>
  flt === "pending" ? f.status === "proposed"
    : flt === "conflicts" ? !!f.conflict
      : flt === "expired" ? f.status === "expired"
        : flt === "rejected" ? f.status === "rejected"
          : f.status !== "rejected" && f.status !== "superseded";

function EditDialog({ org, fact, onClose }: { org: Org; fact: AgentFact; onClose: () => void }) {
  const { data: catalog } = useGetFactoryCatalogQuery();
  const fields = useMemo(() => editableFields(fact), [fact]);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, f.value])));
  const [confirm, { isLoading }] = useConfirmFabFactMutation();
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    let value = fact.value;
    for (const f of fields) {
      const raw = vals[f.key]?.trim() ?? "";
      if (f.numeric) {
        const x = Number(raw.replace(",", "."));
        if (!raw || !Number.isFinite(x)) return setError(t("«{field}» — нужно число.", { field: editLabel(f.path) }));
        value = setPath(value, f.path, editNumber(f, x));
      } else value = setPath(value, f.path, raw);
    }
    try {
      await confirm({ org: org.id, id: fact.id, value }).unwrap();
      onClose();
    } catch (e) {
      { const d = errorDetail(e); setError(agentErrorText(d.code, d.message)); }
    }
  };
  return (
    <Dialog
      title={t("Исправить и подтвердить")}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>{t("Отмена")}</Btn>
          <Btn variant="primary" disabled={isLoading} onClick={save}><Check className="h-4 w-4" />{t("Сохранить и подтвердить")}</Btn>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-2">{factTitle(fact)}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((f) => f.kind === "code" ? (
            <Select key={f.key} label={editLabel(f.path)} value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))}>
              {codeOptions(f, fact.fact_type, catalog).map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
            </Select>
          ) : (
            <TextInput key={f.key} label={editLabel(f.path)} type={f.kind === "date" ? "date" : "text"} value={vals[f.key] ?? ""} inputMode={f.numeric ? "decimal" : undefined} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function RejectDialog({ org, fact, onClose }: { org: Org; fact: AgentFact; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [reject, { isLoading }] = useRejectFabFactMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      title={t("Отклонить факт")}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>{t("Отмена")}</Btn>
          <Btn
            variant="danger"
            disabled={isLoading || !reason.trim()}
            onClick={async () => {
              try {
                await reject({ org: org.id, id: fact.id, reason: reason.trim() }).unwrap();
                onClose();
              } catch (e) {
                { const d = errorDetail(e); setError(agentErrorText(d.code, d.message)); }
              }
            }}
          >
            <X className="h-4 w-4" />{t("Отклонить")}
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-2">{factTitle(fact)}</p>
        <TextArea label={t("Почему")} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Например: в документе другая машина, значение устарело")} required />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function FactRow({ org, agent, f }: { org: Org; agent: Agent; f: AgentFact }) {
  const st = FACT_STATUS[f.status] ?? FACT_STATUS.proposed;
  const can = canConfirmFact(agent, org.my_role, f) && org.status !== "closing";
  const [dlg, setDlg] = useState<null | "edit" | "reject">(null);
  const [confirm, { isLoading }] = useConfirmFabFactMutation();
  const [error, setError] = useState<string | null>(null);
  const details = factDetails(f);
  const by = typeof f.confirmed_by === "string" ? f.confirmed_by : f.confirmed_by?.name;
  return (
    <li className="px-3 py-3 sm:px-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs text-muted">{t(FACT_TYPE[f.fact_type] ?? f.fact_type)}</span>
            <p className="min-w-0 font-medium text-ink [overflow-wrap:anywhere]">{factTitle(f)}</p>
            <Pill tone={st.tone} title={t(st.hint)}>{t(st.label)}</Pill>
          </div>
          {details.length > 0 && (
            <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex min-w-0 gap-1">
                  <dt className="shrink-0 text-muted">{k}:</dt>
                  <dd className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            {f.status === "passport" || f.extracted_by === "passport"
              ? t("Паспорт возможностей")
              : f.source
                ? <>{f.source.title}{f.source.page ? `, ${t("стр. {n}", { n: String(f.source.page) })}` : ""}{f.source.row ? `, ${t("строка {n}", { n: String(f.source.row) })}` : ""}</>
                : sourceNote(f)}
            {f.extracted_by === "template" && <> · {t("из шаблона")}</>}
            {f.extracted_by === "model" && <> · {t("нашёл агент")}</>}
            {f.valid_until && <> · <span className={f.status === "expired" ? "text-danger" : ""}>{t("действует до {date}", { date: fmtDate(f.valid_until) })}</span></>}
            {f.status === "confirmed" && by && <> · {t("подтвердил {name}", { name: by })}</>}
          </p>
          {f.conflict && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded-xl bg-warning-soft px-2.5 py-1.5 text-xs text-ink-2">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
              <span className="min-w-0">
                {t("Расхождение с паспортом: {field} — в паспорте {p}, в документе {d}. В оценке используется {u}; если документ верен, исправьте паспорт.", {
                  field: editLabel(f.conflict.field.split(".")),
                  p: fieldText(f.conflict.field.split(".").pop() ?? "", f.conflict.passport),
                  d: fieldText(f.conflict.field.split(".").pop() ?? "", f.conflict.fact),
                  u: fieldText(f.conflict.field.split(".").pop() ?? "", f.conflict.used ?? f.conflict.fact),
                })}
              </span>
            </p>
          )}
          {f.status === "rejected" && f.rejected_reason && (
            <p className="mt-1.5 text-xs text-ink-2 [overflow-wrap:anywhere]"><span className="text-muted">{t("Причина отклонения")}:</span> {f.rejected_reason}</p>
          )}
          {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
        </div>
        {can && (f.status === "proposed" || f.status === "confirmed") && (
          <div className="flex shrink-0 flex-wrap gap-1.5">
            {f.status === "proposed" && (
              <Btn size="sm" variant="primary" disabled={isLoading} onClick={async () => {
                setError(null);
                try { await confirm({ org: org.id, id: f.id }).unwrap(); } catch (e) { const d = errorDetail(e); setError(agentErrorText(d.code, d.message)); }
              }}>
                <Check className="h-3.5 w-3.5" />{t("Подтвердить")}
              </Btn>
            )}
            {editableFields(f).length > 0 && <Btn size="sm" onClick={() => setDlg("edit")}><Pencil className="h-3.5 w-3.5" />{t("Исправить")}</Btn>}
            <Btn size="sm" variant="ghost" onClick={() => setDlg("reject")}><X className="h-3.5 w-3.5" />{t("Отклонить")}</Btn>
          </div>
        )}
      </div>
      {dlg === "edit" && <EditDialog org={org} fact={f} onClose={() => setDlg(null)} />}
      {dlg === "reject" && <RejectDialog org={org} fact={f} onClose={() => setDlg(null)} />}
    </li>
  );
}

const SOURCE_NOTE: Record<string, string> = {
  source_deleted: "Источник удалён",
  passport: "Паспорт возможностей",
  manual: "Добавлен вручную",
  not_recorded: "Источник не указан",
};

/** Подпись, когда у факта нет источника: код сервера, иначе — по способу извлечения */
function sourceNote(f: AgentFact): string {
  const n = f.source_note;
  if (n?.code && SOURCE_NOTE[n.code]) return t(SOURCE_NOTE[n.code]);
  if (n?.label) return t(n.label);
  return f.extracted_by === "human" ? t("Добавлен вручную") : t("Источник не указан");
}

export default function Facts({ org, agent }: { org: Org; agent: Agent }) {
  const [params, setParams] = useSearchParams();
  const flt = (FILTERS.find((x) => x.id === params.get("filter"))?.id ?? "active") as Filter;
  const type = (params.get("type") as FactType | null) ?? null;
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const { data: facts, isLoading, error } = useGetFabFactsQuery({ org: org.id });
  const { data: catalog } = useGetFactoryCatalogQuery();
  setFactCatalog(catalog); // до разметки списка: подписи кодов процессов и материалов
  const seeRates = agentCan(agent, org.my_role, "view_rates");
  const types = FACT_TYPES_UI.filter((x) => x !== "rate" || seeRates);
  const all = facts ?? [];
  const byFilter = all.filter((f) => match(f, flt));
  const shown = byFilter.filter((f) => !type || f.fact_type === type);
  const count = (fl: Filter) => all.filter((f) => match(f, fl)).length;
  const confirmHint = seeRates && !agentCan(agent, org.my_role, "confirm_facts")
    ? t("Вы можете подтверждать только ставки. Остальные факты подтверждают владелец и технолог.")
    : !agentCan(agent, org.my_role, "confirm_rates") && agentCan(agent, org.my_role, "confirm_facts")
      ? t("Ставки видят и подтверждают владелец и менеджер.")
      : null;

  return (
    <Panel title={t("Факты о производстве")}>
      <p className="mb-4 text-sm text-ink-2">{t("В оценке заказа участвуют только факты из паспорта и подтверждённые сотрудником. То, что агент нашёл в документах сам, ждёт вашего решения.")}</p>
      <div className="mb-3 grid gap-3 sm:grid-cols-[minmax(0,21rem)_1fr] sm:items-end">
        <Select label={t("Показать")} value={flt} onChange={(e) => set({ filter: e.target.value === "active" ? null : e.target.value })}>
          {FILTERS.map((x) => <option key={x.id} value={x.id}>{`${t(x.label)} · ${count(x.id)}`}</option>)}
        </Select>
        {confirmHint && <p className="text-xs text-muted sm:pb-3">{confirmHint}</p>}
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        <Chip active={!type} onClick={() => set({ type: null })}>{t("Все")} <span className="tabular-nums opacity-70">{byFilter.length}</span></Chip>
        {types.map((x) => {
          const n = byFilter.filter((f) => f.fact_type === x).length;
          if (!n && type !== x) return null;
          return (
            <Chip key={x} active={type === x} onClick={() => set({ type: type === x ? null : x })}>
              {t(FACT_TYPE[x])} <span className="tabular-nums opacity-70">{n}</span>
            </Chip>
          );
        })}
      </div>
      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted">{t("Загружаем…")}</p>
      ) : error ? (
        <Notice tone="danger">{agentErrorText(errorDetail(error).code)}</Notice>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{flt === "pending" ? t("Все факты разобраны — подтверждать нечего.") : t("Фактов с такими условиями нет.")}</p>
      ) : (
        <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-card ring-1 ring-line/70">
          {shown.map((f) => <FactRow key={f.id} org={org} agent={agent} f={f} />)}
        </ul>
      )}
    </Panel>
  );
}
