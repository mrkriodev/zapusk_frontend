import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Dna, Download, X } from "lucide-react";
import type { CadState } from "../../types/apiTypes/CadTypes";
import type { DnaSource, ModelPassport, PassportCheck } from "../../types/apiTypes/LabDnaTypes";
import { useGetCadPassportQuery, useLazyDownloadDnaQuery, useLazyDownloadPassportQuery } from "../../api/repository/LabDnaApi";
import { getLocale, t } from "../../i18n/i18n";
import { formatQuantity } from "../../utils/units";
import { useHumanSpec } from "../../modelplace/specLabels";
import { criterionLabel, marginBasis, saveJson, shortChecksum } from "./dnaUi";
import { launchRows } from "./launchRows";

/** C2 (zapusk #224, zapusk.passport/1): паспорт модели — разделы контракта 3.2. Сервер собирает его при чтении. */

const PROVENANCE: Record<string, string> = {
  launch: "по подтверждённой спецификации",
  revise: "по правке из чертежа",
  reconstructed: "восстановлена по параметрам версии",
};
const ORIGIN: Record<string, string> = {
  user: "введено пользователем",
  default: "значение по умолчанию",
  derived: "вычислено",
  catalog: "из каталога",
  previous: "из предыдущей версии",
};
const CLASS_STATUS: Record<string, string> = {
  verified: "проверенный класс",
  working: "рабочий класс",
  experimental: "экспериментальный класс",
  research: "исследовательский класс",
};
const VERDICT: Record<string, string> = {
  pass: "проверки пройдены",
  warn: "есть замечания",
  fail: "не проходит проверку",
  error: "проверки не выполнены",
  info: "справочно",
  not_run: "не выполнялась",
};
const VERDICT_TONE: Record<string, string> = {
  pass: "bg-accent-soft text-accent-text ring-accent/30",
  warn: "bg-warning-soft text-warning ring-warning/30",
  fail: "bg-danger-soft text-danger ring-danger/30",
  error: "bg-warning-soft text-warning ring-warning/30",
};
const label = (map: Record<string, string>, key: string | null | undefined) => (key ? (map[key] ? t(map[key]) : key) : "—");
const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" }) : null);
const text = (value: unknown): string => {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return formatQuantity(value);
  if (typeof value === "boolean") return value ? t("да") : t("нет");
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(text).join(", ");
  return JSON.stringify(value);
};
/** Скалярные поля объекта отчёта (engineering, level2) — без вложенных структур */
const scalars = (value: Record<string, unknown> | null | undefined) =>
  Object.entries(value ?? {}).filter(([key, item]) => key !== "limitations" && (item == null || typeof item !== "object")).slice(0, 10);

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const headingId = useId();
  return <section data-passport-section={id} aria-labelledby={headingId} className="border-t border-line pt-4">
    <h3 id={headingId} className="text-sm font-semibold text-ink">{title}</h3>
    <div className="mt-2 text-xs text-ink-2">{children}</div>
  </section>;
}
function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
    {rows.map(([name, value]) => <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="min-w-0 break-words text-ink">{value}</dd></div>)}
  </dl>;
}
const sourceText = (s: DnaSource | string) => typeof s === "string" ? s : [s.id, s.registry_id].filter(Boolean).join(" · ") + (s.title ? ` — ${s.title}` : "");

function CheckRow({ check }: { check: PassportCheck }) {
  const value = typeof check.value === "number" ? formatQuantity(check.value, check.unit, 3, check.unit_label) : text(check.value);
  const limit = typeof check.limit === "number" ? formatQuantity(check.limit, check.unit, 3, check.unit_label) : null;
  const verdict = String(check.verdict ?? "");
  return <li data-check={check.check} data-verdict={verdict} className="rounded-lg bg-panel-2 p-2.5">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <span className="font-medium text-ink">{check.title || criterionLabel(check.check)}</span>
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${VERDICT_TONE[verdict] ?? "bg-panel-3 text-ink-2 ring-line"}`}>{label(VERDICT, verdict)}</span>
    </div>
    <p className="mt-1">{limit ? t("{value} при пределе {limit}", { value, limit }) : value}
      {typeof check.margin === "number" && <> · {t("запас {margin}", { margin: formatQuantity(check.margin) })}</>}
      {check.uncertainty != null && check.uncertainty !== "" && <> · {t("погрешность {value}", { value: text(check.uncertainty) })}</>}
    </p>
    <p className="mt-0.5 text-muted">{[check.level && t("уровень {level}", { level: check.level }), check.method && t("метод: {method}", { method: check.method })].filter(Boolean).join(" · ")}
      {(check.sources?.length ?? 0) > 0 && <> · {t("источники: {list}", { list: (check.sources ?? []).map((s) => typeof s === "string" ? s : s.id || s.registry_id).join(", ") })}</>}
    </p>
  </li>;
}

function Body({ passport }: { passport: ModelPassport }) {
  const human = useHumanSpec();
  const { request, dna, generator, calculations, limitations, dimensions, status } = passport;
  const checks = passport.checks ?? [];
  const summary = passport.checks_summary ?? {};
  const unconfirmed = limitations.unconfirmed_values ?? [];
  const margin = limitations.engineering_margin ?? [];
  const warnings = [...(limitations.method_limitations ?? []), ...(limitations.warnings ?? [])].map(text).filter((s) => s !== "—");
  const decided = Number(dimensions.confirmed ?? 0) + Number(dimensions.corrected ?? 0);
  const mismatches = passport.conformance?.mismatches?.length ?? 0;
  const adjustments = passport.conformance?.adjustments?.length ?? 0;
  const runs = calculations.fem_runs ?? [];
  const verdict = status.verdict ?? summary.verdict ?? null;
  return <div className="space-y-4">
    <div data-passport-status className="flex flex-wrap items-center gap-2 text-xs">
      {status.product_class && <span className="rounded-full bg-panel-2 px-2.5 py-1 text-ink-2">{[status.product_class.title || status.product_class.id, label(CLASS_STATUS, status.product_class.status ?? limitations.class_status)].filter(Boolean).join(" · ")}</span>}
      {verdict && <span data-verdict={verdict} className={`rounded-full px-2.5 py-1 font-medium ring-1 ${VERDICT_TONE[verdict] ?? "bg-panel-2 text-ink-2 ring-line"}`}>{label(VERDICT, verdict)}</span>}
    </div>

    {/* Неподтверждённые значения и «инженерный запас» — отдельной плашкой (контракт, раздел 7) */}
    {(unconfirmed.length > 0 || margin.length > 0) && <div role="note" data-passport-unconfirmed className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs text-warning">
      {unconfirmed.length > 0 && <>
        <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden />{t("Не подтверждены пользователем ({count})", { count: unconfirmed.length })}</p>
        <ul className="mt-1.5 space-y-1">{unconfirmed.map((item) => {
          const spec = human({ key: item.key, label: item.key, value: "" });
          const value = typeof item.value === "number" ? formatQuantity(item.value, item.unit ?? spec.unit) : text(item.value);
          return <li key={`${item.section}.${item.key}`} data-unconfirmed={item.key} className="break-words"><span className="font-medium">{spec.label}</span>: {value} <span className="opacity-80">({label(ORIGIN, item.origin)})</span></li>;
        })}</ul>
        <p className="mt-1.5 opacity-90">{t("Эти значения модель использует с отметкой в паспорте. Подтвердите их в спецификации, чтобы снять отметку.")}</p>
      </>}
      {margin.length > 0 && <>
        <p className={`font-medium ${unconfirmed.length ? "mt-3" : ""}`}>{t("Пороги без первичного источника — инженерный запас")}</p>
        <ul className="mt-1.5 space-y-1">{margin.map((c) => <li key={c.id} data-margin={c.id} className="break-words">{criterionLabel(c.id, c.title)}: {typeof c.value === "number" ? formatQuantity(c.value, c.unit) : text(c.value)}{marginBasis(c) ? ` — ${marginBasis(c)}` : ""}</li>)}</ul>
      </>}
    </div>}

    <Section id="request" title={t("Запрос")}>
      {request.text ? <blockquote className="whitespace-pre-wrap break-words border-l-2 border-line pl-3 text-ink">{request.text}</blockquote> : <p className="text-muted">{t("Исходный запрос для этой версии не сохранён.")}</p>}
      <div className="mt-2"><Rows rows={[
        ...(date(request.requested_at) ? [[t("Время запроса"), date(request.requested_at)] as [string, ReactNode]] : []),
        ...(request.draft_revision != null ? [[t("Ревизия спецификации"), String(request.draft_revision)] as [string, ReactNode]] : []),
        ...(request.base_version != null ? [[t("Построена от версии"), `v${request.base_version}`] as [string, ReactNode]] : []),
        ...(request.restored_from != null ? [[t("Восстановлена из"), `v${request.restored_from}`] as [string, ReactNode]] : []),
        ...launchRows(request.launch),
      ]} /></div>
    </Section>

    <Section id="dna" title={t("ДНК изделия")}>
      <Rows rows={[
        [t("Формат ДНК"), dna.schema ?? "—"],
        [t("Контрольная сумма (sha256)"), dna.checksum ? <code data-passport-checksum className="break-all font-mono text-ink">{dna.checksum}</code> : "—"],
        [t("Как получена"), label(PROVENANCE, dna.provenance)],
      ]} />
    </Section>

    <Section id="generator" title={t("Генератор")}>
      {generator.known ? <Rows rows={[
        [t("Сборка платформы"), generator.platform_build ?? "—"],
        [t("Геометрическое ядро"), generator.geometry_engine ?? "—"],
        [t("Режим построения"), generator.cad_generation_mode ?? "—"],
        [t("Версия базы знаний"), generator.zapusk_kb_version ?? "—"],
        [t("Класс изделия"), [generator.lab_class?.id, generator.lab_class?.status && label(CLASS_STATUS, generator.lab_class.status)].filter(Boolean).join(" · ") || "—"],
        [t("Версия глоссария"), generator.glossary_version ?? "—"],
        [t("Схема ДНК"), generator.dna_schema ?? "—"],
      ]} /> : <p className="text-muted">{t("Сведения о генераторе для этой версии не сохранялись (версия построена до паспорта).")}</p>}
    </Section>

    <Section id="calculations" title={t("Расчёты")}>
      {!calculations.engineering && !calculations.level2 && runs.length === 0 && <p className="text-muted">{t("Расчётов для этой версии нет.")}</p>}
      {calculations.engineering && <div><p className="font-medium text-ink">{t("Инженерный расчёт")}{calculations.engineering.llm === false ? ` · ${t("без LLM")}` : ""}</p>
        <div className="mt-1"><Rows rows={scalars(calculations.engineering).filter(([key]) => key !== "llm").map(([key, value]) => [key, text(value)])} /></div></div>}
      {calculations.level2 && <div className="mt-3"><p className="font-medium text-ink">{t("МКЭ уровня 2")}</p>
        <div className="mt-1"><Rows rows={scalars(calculations.level2).map(([key, value]) => [key, text(value)])} /></div></div>}
      {runs.length > 0 && <div className="mt-3"><p className="font-medium text-ink">{t("Расчёты МКЭ ({count})", { count: runs.length })}</p>
        <ul className="mt-1 space-y-1">{runs.map((run) => <li key={run.id} data-fem-run={run.id} className="break-words">
          {run.run_id || run.id} · {run.status ?? "—"}{date(run.created_at) ? ` · ${date(run.created_at)}` : ""}
          {run.from_version != null && run.from_version !== passport.version && <span className="text-muted"> · {t("из v{version}", { version: run.from_version })}</span>}
        </li>)}</ul></div>}
    </Section>

    <Section id="checks" title={t("Проверки ({count})", { count: checks.length })}>
      {checks.length ? <ul className="space-y-1.5">{checks.map((check, index) => <CheckRow key={`${check.check}-${index}`} check={check} />)}</ul>
        : <p className="text-muted">{summary.verdict === "error" ? t("Инженерные проверки не выполнены из-за ошибки.") : t("Проверок для этой версии нет.")}</p>}
    </Section>

    <Section id="conformance" title={t("Соответствие запросу")}>
      <Rows rows={[
        [t("Статус"), passport.conformance?.status === "checked" ? t("проверено сервером") : passport.conformance?.status === "deviated" ? t("есть отклонения") : text(passport.conformance?.status)],
        [t("Отклонения параметров"), String(mismatches)],
        [t("Корректировки построителя"), String(adjustments)],
      ]} />
    </Section>

    <Section id="limitations" title={t("Ограничения")}>
      {limitations.class_status && <p>{t("Статус класса изделия: {status}", { status: label(CLASS_STATUS, limitations.class_status) })}</p>}
      {warnings.length > 0 ? <ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}</ul>
        : <p className="mt-1 text-muted">{t("Других ограничений и предупреждений нет.")}</p>}
      {limitations.research != null && <p className="mt-1 break-words">{t("Исследование: {value}", { value: text(limitations.research) })}</p>}
    </Section>

    <Section id="dimensions" title={t("Размеры паспорта")}>
      <p>{t("Подтверждено {done} из {total}", { done: decided, total: Number(dimensions.total ?? 0) })}</p>
    </Section>

    <Section id="sources" title={t("Источники ({count})", { count: passport.sources?.length ?? 0 })}>
      {passport.sources?.length ? <ul className="space-y-1">{passport.sources.map((s, i) => <li key={s.registry_id ?? i} className="break-words">{sourceText(s)}</li>)}</ul> : <p className="text-muted">—</p>}
    </Section>
  </div>;
}

export default function PassportModal({ cad, conversationId, onClose }: { cad: CadState; conversationId: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  const args = { conversationId, version: cad.version };
  const { data, isLoading, isError, refetch } = useGetCadPassportQuery(args);
  const [getDna, dnaState] = useLazyDownloadDnaQuery();
  const [getPassport, passportState] = useLazyDownloadPassportQuery();
  const [failed, setFailed] = useState<string | null>(null);
  const save = async (kind: "dna" | "passport") => {
    setFailed(null);
    try {
      const file = await (kind === "dna" ? getDna(args) : getPassport(args)).unwrap();
      saveJson(file.blob, file.fileName ?? `${kind}_v${cad.version}.json`);
    } catch {
      setFailed(kind === "dna" ? t("Не удалось скачать ДНК. Попробуйте ещё раз.") : t("Не удалось скачать паспорт. Попробуйте ещё раз."));
    }
  };
  const btn = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60";
  const sha = data?.dna.checksum ?? cad.dna_checksum;
  return <dialog ref={dialog} aria-labelledby={titleId} data-passport onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className="m-auto w-[calc(100%_-_24px)] max-w-2xl overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-black/35">
    <div className="thin-scroll max-h-[85dvh] overflow-y-auto rounded-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-medium tracking-tight">{t("Паспорт модели · CAD v{version}", { version: cad.version })}</h2>
          {sha && <p className="mt-0.5 text-xs text-muted" title={sha}>{t("ДНК")} <code className="font-mono text-ink-2">{shortChecksum(sha)}</code></p>}
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label={t("Закрыть паспорт модели")} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink-2 text-surface hover:bg-ink"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void save("dna")} disabled={dnaState.isFetching} className={`${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover`}><Dna className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{t("Скачать ДНК (JSON)")}</button>
        <button type="button" onClick={() => void save("passport")} disabled={passportState.isFetching} className={`${btn} bg-panel-2 text-ink ring-1 ring-line enabled:hover:bg-panel-3`}><Download className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{t("Скачать паспорт (JSON)")}</button>
      </div>
      {failed && <p role="alert" className="mt-2 text-xs text-danger">{failed}</p>}
      <div className="mt-4">
        {isLoading && <p className="py-6 text-center text-sm text-muted">{t("Загрузка паспорта…")}</p>}
        {isError && <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
          {t("Не удалось загрузить паспорт модели.")} <button type="button" onClick={() => void refetch()} className="font-medium underline">{t("Повторить")}</button>
        </div>}
        {data && <Body passport={data} />}
      </div>
    </div>
  </dialog>;
}
