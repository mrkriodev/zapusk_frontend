import { useEffect, useId, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { AlertTriangle, Check, GitCompareArrows, Loader2 } from "lucide-react";
import { useGetCapabilitiesQuery } from "../../api/repository/FemApi";
import { useApplyDesignVariantMutation, useLazyGetDesignVariantsQuery } from "../../api/repository/DesignVariantsApi";
import { baseApi } from "../../api/baseApi";
import { conversationApi } from "../../api/repository/ConversationsApi";
import { paramLabel, paramUnit } from "../../glossary/capabilityLabels";
import { useParamGlossary } from "../../glossary/paramGlossary";
import { getLang, getLocale, t } from "../../i18n/i18n";
import type { AppDispatch } from "../../store/store";
import type { ConfirmCardField, DialogDraft } from "../../types/apiTypes/DialogTypes";
import type { DesignVariant, DesignVariantChange, DesignVariants as Data } from "../../types/apiTypes/DesignVariantsTypes";
import { emptyReason, errorCode, KIND_LABELS, MAX_PENDING_POLLS, PENDING_POLL_MS, staleDraft, unavailableReason } from "./variantsUi";

type Props = {
  conversationId: string;
  /** Ревизия черновика карточки «Как я понял»; при новой ревизии карточка перемонтируется — список сбрасывается */
  draftRevision: number;
  product?: string | null;
  /** Поля карточки: подписи и единицы для строки «что меняется» */
  fields: ConfirmCardField[];
  /** Идёт ход диалога или запуск — выбрать вариант нельзя */
  busy: boolean;
};

const fmt = (value: number, digits = 1) => value.toLocaleString(getLocale(), { maximumFractionDigits: digits });
const signed = (value: number, digits = 1) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${fmt(Math.abs(value), digits)}`;

/** Кнопка «Показать варианты» под карточкой «Как я понял» (B2 / T84, zapusk #249). Только при
 *  features.design_variants === true и для сборки ЖРД; по умолчанию вариант один — черновик пользователя. */
export default function DesignVariants(props: Props) {
  const features = useGetCapabilitiesQuery().data?.features;
  // 404 по ручке — флаг выключен или диалог чужой: кнопку прячем до перемонтирования карточки
  const [gone, setGone] = useState(false);
  if (features?.design_variants !== true || gone) return null;
  if ((props.product ?? "engine_assembly") !== "engine_assembly") return null;
  return <VariantsBlock {...props} onGone={() => setGone(true)} />;
}

function VariantsBlock({ conversationId, draftRevision, product, fields, busy, onGone }: Props & { onGone: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [load, query] = useLazyGetDesignVariantsQuery();
  const [apply, applying] = useApplyDesignVariantMutation();
  const headingId = useId();
  const timer = useRef<number | undefined>(undefined);
  const data = query.currentData;
  const pending = data?.status === "pending";
  const slow = pending && attempt >= MAX_PENDING_POLLS;

  const setFreshDraft = (fresh: DialogDraft) => dispatch(conversationApi.util.updateQueryData("getConservationById", conversationId, (conv) => {
    if (conv.dialog_state && fresh.revision > conv.dialog_state.draft.revision) conv.dialog_state.draft = fresh;
  }));
  const refreshConversation = () => dispatch(baseApi.util.invalidateTags([{ type: "Conversations", id: conversationId }]));
  const request = (next: number) => {
    setAttempt(next);
    load({ conversationId, draftRevision, attempt: next, lang: getLang() }).unwrap().catch((error: unknown) => {
      const { status } = errorCode(error);
      if (status === 404) onGone();
      // 409 draft_revision_stale: спиннер не оставляем — сообщение и «Повторить» (Body). Свежий черновик из тела 409
      // сразу кладём в кэш: карточка перемонтируется с новой ревизией, и «Повторить» не получит 409 снова
      else if (status === 409) {
        const fresh = staleDraft(error);
        if (fresh) setFreshDraft(fresh);
        refreshConversation();
      }
    });
  };
  // pending: расчёт идёт дольше 8 с — повторяем GET через 1,5 с, пока не будет ready/unavailable
  useEffect(() => {
    if (!open || !pending || slow || query.isFetching) return;
    timer.current = window.setTimeout(() => request(attempt + 1), PENDING_POLL_MS);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- request пересоздаётся на каждый рендер
  }, [open, pending, slow, query.isFetching, attempt]);

  const onToggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    setNotice(null);
    request(0);
  };

  const onApply = async (variant: DesignVariant) => {
    if (!data) return;
    setNotice(null);
    try {
      await apply({ conversationId, key: variant.key, draftRevision: data.draft_revision }).unwrap();
      // Новая ревизия перемонтирует карточку «Как я понял» вместе с этим блоком
    } catch (error) {
      const { status, code } = errorCode(error);
      if (status === 404 && !code) onGone();
      else if (code === "draft_revision_stale") {
        setNotice(t("Черновик изменился. Варианты посчитаем для новой ревизии."));
        const fresh = staleDraft(error);
        if (fresh) setFreshDraft(fresh);
        refreshConversation();
      } else if (code === "variants_not_ready" || code === "variant_not_found") {
        setNotice(t("Варианты пересчитаны. Выберите вариант ещё раз."));
        request(attempt + 1);
      } else setNotice(t("Не удалось выбрать вариант. Попробуйте ещё раз."));
    }
  };

  return (
    <div data-design-variants className="mt-3">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? headingId : undefined}
        className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent">
        <GitCompareArrows aria-hidden="true" className="h-4 w-4" />
        {open ? t("Скрыть варианты") : t("Показать варианты")}
      </button>
      {open && (
        <section aria-labelledby={headingId} data-variants-status={data?.status ?? "loading"}
          className="mt-3 rounded-2xl bg-card p-4 text-ink shadow-[0_8px_28px_rgb(0_0_0/0.08)] ring-1 ring-line">
          <h3 id={headingId} className="text-[15px] font-medium leading-snug">{t("Варианты черновика")}</h3>
          <p className="mt-1 text-xs text-muted">{t("Быстрая оценка до генерации: та же модель, что у полного расчёта. Тяга, топливо и заданные вами значения не меняются.")}</p>
          {notice && <p role="status" className="mt-3 rounded-xl bg-panel px-3 py-2 text-[13px] text-ink-2">{notice}</p>}
          <Body data={data} loading={!data || (pending && !slow)} slow={slow} failed={query.isError} stale={query.isError && errorCode(query.error).status === 409}
            onRetry={() => request(attempt + 1)} fields={fields} product={product}
            disabled={busy || applying.isLoading} applyingKey={applying.isLoading ? applying.originalArgs?.key : undefined} onApply={onApply} />
        </section>
      )}
    </div>
  );
}

type BodyProps = {
  data?: Data; loading: boolean; slow: boolean; failed: boolean; stale: boolean; onRetry: () => void;
  fields: ConfirmCardField[]; product?: string | null; disabled: boolean; applyingKey?: string; onApply: (v: DesignVariant) => void;
};

function Body({ data, loading, slow, failed, stale, onRetry, fields, product, disabled, applyingKey, onApply }: BodyProps) {
  if (failed || slow) {
    return (
      <div role="alert" data-variants-error={stale ? "stale" : slow ? "slow" : "failed"} className="mt-3 flex flex-wrap items-center gap-3 text-[13px] text-ink-2">
        <span>{slow ? t("Варианты считаются дольше обычного.")
          : stale ? t("Черновик изменился. Варианты посчитаем для новой ревизии.") : t("Не удалось получить варианты.")}</span>
        <button type="button" onClick={onRetry} className="rounded-full bg-panel-2 px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-panel-3">{t("Повторить")}</button>
      </div>
    );
  }
  if (loading || !data) {
    return (
      <p role="status" className="mt-3 flex items-center gap-2 text-[13px] text-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        {t("Считаю варианты…")}
      </p>
    );
  }
  if (data.status === "unavailable") {
    return <p data-variants-reason className="mt-3 text-[13px] text-ink-2">{unavailableReason(data.reason, getLang())}</p>;
  }
  const base = data.base ?? null;
  return (
    <>
      {data.variants.length === 0 && (
        <p data-variants-reason className="mt-3 text-[13px] text-ink-2">{emptyReason(data.reason, getLang())}</p>
      )}
      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {base && <VariantCard variant={base} base={null} best={data.best} fields={fields} product={product} />}
        {data.variants.map((variant) => (
          <VariantCard key={variant.key} variant={variant} base={base} best={data.best} fields={fields} product={product}
            disabled={disabled} applying={applyingKey === variant.key} onApply={() => onApply(variant)} />
        ))}
      </ul>
    </>
  );
}

type CardProps = {
  variant: DesignVariant; base: DesignVariant | null; best?: Data["best"];
  fields: ConfirmCardField[]; product?: string | null;
  disabled?: boolean; applying?: boolean; onApply?: () => void;
};

function VariantCard({ variant, base, best, fields, product, disabled, applying, onApply }: CardProps) {
  const glossary = useParamGlossary();
  const isBase = variant.key === "base";
  const title = t(KIND_LABELS[variant.kind] ?? variant.label);
  const badges = [
    best?.isp === variant.key && t("наибольший Isp"),
    best?.mass === variant.key && t("легче всех"),
    best?.margin === variant.key && t("наибольший запас"),
  ].filter((item): item is string => Boolean(item));
  const changes = changeParts(variant.change, variant.change_display, fields, product, glossary);
  const isp = variant.isp_vac_s;
  const ispDelta = isp != null && base?.isp_vac_s != null ? isp - base.isp_vac_s : null;
  const mass = variant.mass;
  const massDelta = mass?.mass_kg != null && base?.mass?.mass_kg ? ((mass.mass_kg - base.mass.mass_kg) / base.mass.mass_kg) * 100 : null;
  const m = variant.margins ?? {};
  const pct = (value: number | null | undefined) => (value == null ? "—" : `${fmt(value)} %`);
  return (
    <li data-variant-key={variant.key} data-variant-kind={variant.kind} data-status={variant.status}
      className={`flex flex-col rounded-xl px-3 py-2.5 ring-1 ${isBase ? "bg-panel ring-line" : "bg-card ring-line"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h4 className="text-sm font-medium">{title}</h4>
        {isBase && <span className="text-xs text-muted">{t("текущий черновик")}</span>}
      </div>
      {(badges.length > 0 || variant.status === "warn") && (
        <div className="mt-1 flex flex-wrap gap-1">
          {badges.map((badge) => <span key={badge} className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-strong">{badge}</span>)}
          {variant.status === "warn" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">
              <AlertTriangle aria-hidden="true" className="h-3 w-3" />{t("с оговорками")}
            </span>
          )}
          {variant.status === "fail" && isBase && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">{t("не проходит")}</span>}
        </div>
      )}
      {!isBase && <p data-variant-change className="mt-1.5 text-[13px] text-ink-2">{changes.length ? changes.join("; ") : t("без изменений")}</p>}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
        <dt className="text-muted">{t("Isp (вакуум)")}</dt>
        <dd data-metric="isp" className="text-right font-medium">
          {isp == null ? "—" : t("{value} с", { value: fmt(isp) })}
          {ispDelta != null && Math.abs(ispDelta) >= 0.05 && <span className="ml-1 font-normal text-muted">({signed(ispDelta)})</span>}
        </dd>
        <dt className="text-muted">{t("Масса")}</dt>
        <dd data-metric="mass" className="text-right font-medium">
          {mass?.mass_kg == null ? <span className="font-normal text-muted">{t("не оценена")}</span> : <>
            {t("≈ {value} кг", { value: fmt(mass.mass_kg, 2) })}
            {massDelta != null && Math.abs(massDelta) >= 0.5 && <span className="ml-1 font-normal text-muted">({signed(massDelta, 0)} %)</span>}
            <span className="block text-[11px] font-normal text-muted">
              {mass.uncertainty_pct != null ? t("оценка ±{pct} %", { pct: fmt(mass.uncertainty_pct, 0) }) : t("погрешность не оценена")}
            </span>
          </>}
        </dd>
        <dt className="text-muted">{t("Запас по стенке")}</dt><dd data-metric="Twg" className="text-right">{pct(m.Twg_pct)}</dd>
        <dt className="text-muted">{t("Запас по коксованию")}</dt><dd data-metric="coking" className="text-right">{pct(m.Twc_coking_pct)}</dd>
        <dt className="text-muted">{t("Запас по Δp/Pc")}</dt><dd data-metric="dp" className="text-right">{pct(m.dp_pct)}</dd>
        <dt className="text-muted">{t("Запас до отрыва")}</dt><dd data-metric="separation" className="text-right">{pct(m.separation_pct)}</dd>
        {/* null — то же число, что «Запас по стенке» (zapusk #271): вторую строку не показываем */}
        {m.material_T_pct != null && <>
          <dt className="text-muted">{t("Запас по T материала")}</dt><dd data-metric="material_T" className="text-right">{pct(m.material_T_pct)}</dd>
        </>}
      </dl>
      {!isBase && onApply && (
        <button type="button" onClick={onApply} disabled={disabled}
          className="mt-3 inline-flex items-center justify-center gap-1.5 self-start rounded-full bg-accent-strong px-4 py-1.5 text-[13px] font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
          {applying ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Check aria-hidden="true" className="h-4 w-4" />}
          {applying ? t("Выбираю…") : t("Выбрать этот вариант")}
        </button>
      )}
    </li>
  );
}

/** «Степень расширения: 16,6; завеса 30 % горючего» — подписи полей с карточки на языке сайта, без сырых ключей. */
/** «CU-04 — …»: неразрывный дефис в коде профиля, чтобы перенос не разрывал «CU-» и «04» */
const noBreakCode = (text: string) => text.replace(/^([A-Z]{1,4})-(\d+)/, "$1\u2011$2");

function changeParts(change: DesignVariantChange, display: Record<string, string> | null | undefined, fields: ConfirmCardField[], product: string | null | undefined, glossary: ReturnType<typeof useParamGlossary>): string[] {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(change ?? {})) {
    if (key === "film_cooling_pct") {
      if (typeof value === "number") parts.push(t("завеса {pct} % горючего", { pct: fmt(value) }));
      continue;
    }
    if (key === "material_profile_id") {
      // Название состояния, как в спецификации («CU-04 — EOS M 400, …»), — из change_display; нет — код
      parts.push(value == null ? t("состояние материала: по умолчанию")
        : t("состояние материала: {value}", { value: noBreakCode(display?.material_profile_id || String(value)) }));
      continue;
    }
    const field = fields.find((item) => item.key === key);
    if (!field || value == null) continue;
    const label = paramLabel(glossary, field.glossary_key || field.key, field.label, product);
    const unit = paramUnit(field.unit);
    const shown = typeof value === "number" ? fmt(value, 3) : String(value);
    parts.push(`${label}: ${shown}${unit && typeof value === "number" ? ` ${unit}` : ""}`);
  }
  return parts;
}
