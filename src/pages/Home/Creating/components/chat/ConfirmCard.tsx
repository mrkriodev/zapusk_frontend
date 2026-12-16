import { useId, useState, type ReactNode } from "react";
import { AccessSlot } from "../../../../../access/lazy";
import { AlertTriangle, Check, OctagonX } from "lucide-react";
import { useGetSettingsQuery, useUpdateSettingsMutation } from "../../../../../api/repository/SettingsApi";
import ParamLabel from "../../../../../glossary/ParamLabel";
import { paramLabel } from "../../../../../glossary/capabilityLabels";
import { useParamGlossary } from "../../../../../glossary/paramGlossary";
import { getLocale, t } from "../../../../../i18n/i18n";
import type { ConfirmCard as Card, ConfirmCardField, ConfirmLevel, PairCheck as PairCheckData } from "../../../../../types/apiTypes/DialogTypes";
import PairCheck from "./PairCheck";
import LaunchEstimateBlock from "../../../../../lab/launch/LaunchEstimateBlock";
import type { LaunchEstimateState } from "../../../../../lab/launch/useLaunchEstimate";
import DesignVariants from "../../../../../lab/variants/DesignVariants";

type Props = {
  card: Card;
  /** Изделие черновика: для его полей глоссарий ищет `product.field` */
  product?: string | null;
  busy: boolean;
  launching: boolean;
  onLaunch: () => void;
  onFix: () => void;
  /** Ранняя проверка пары (draft.pair_check, T83): под карточкой, запуск не блокирует */
  pairCheck?: PairCheckData | null;
  onApplyAlternative?: (text: string) => void;
  /** C4: оценка запуска; лимит тарифа исчерпан — «Запустить» неактивна */
  launchEstimate?: LaunchEstimateState;
  /** B2: «Показать варианты» — диалог черновика (кнопка только при features.design_variants) */
  conversationId?: string | null;
};

const rowTone: Record<ConfirmLevel, string> = {
  ok: "",
  atypical: "bg-warning-soft ring-1 ring-warning/40",
  invalid: "bg-danger-soft ring-1 ring-danger/40",
};
const valueTone: Record<ConfirmLevel, string> = { ok: "text-ink", atypical: "text-warning", invalid: "text-danger" };

function number(value: number) {
  return value.toLocaleString(getLocale(), { maximumFractionDigits: 6 });
}

function originNote(field: ConfirmCardField) {
  if (field.origin === "user_file") {
    return field.source_text ? t("из вашего файла: «{text}»", { text: field.source_text }) : t("из вашего файла");
  }
  if (field.source_text) return t("вы написали «{text}»", { text: field.source_text });
  if (field.origin === "default") return t("по умолчанию");
  if (field.origin === "previous") return t("из прошлой версии");
  // B2: значение из выбранного варианта («Показать варианты»)
  if (field.origin === "variant") return t("из варианта");
  return null;
}

type RowProps = {
  field: ConfirmCardField;
  /** Подсказка к значению (T151: исходный текст файла value_raw) */
  valueTitle?: string;
  product?: string | null;
  /** Своя подпись под значением вместо «вы написали…» (T146: место в файле и уверенность) */
  note?: ReactNode;
  /** Доп. содержимое строки (T146: ручное подтверждение) */
  children?: ReactNode;
};

/** Строка карточки «Как я понял»; переиспользуется карточкой файла (T146) */
export function ConfirmRow({ field, product, note: noteOverride, valueTitle, children }: RowProps) {
  // Значение в СИ показываем, когда оно отличается от внутренней единицы черновика (Pc: МПа → Па)
  const si = field.si_value != null && field.si_unit && field.si_unit !== field.unit
    ? `${number(field.si_value)} ${field.si_unit}` : null;
  const note = noteOverride ?? originNote(field);
  const Icon = field.level === "invalid" ? OctagonX : field.level === "atypical" ? AlertTriangle : null;
  const unset = field.display == null || field.display === "";
  // T151-15: GET диалога отдаёт карточку по-русски — подпись на языке сайта по ключу глоссария
  const glossary = useParamGlossary();
  const label = paramLabel(glossary, field.glossary_key || field.key, field.label, product);
  return (
    <li data-level={field.level} data-field-key={field.key} className={`rounded-xl px-3 py-2 ${rowTone[field.level]}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="min-w-0 text-[13px] text-ink-2">
          {field.glossary_key
            ? <ParamLabel label={label} glossaryKey={field.glossary_key} product={product} unit={field.unit} warn={false} />
            : label}
        </span>
        <span title={valueTitle} className={`flex items-center gap-1.5 text-right text-sm font-medium ${valueTone[field.level]}`}>
          {Icon && <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />}
          {unset ? <span className="font-normal text-muted">{t("не задано")}</span> : field.display}
        </span>
      </div>
      {(note || si) && (
        <div className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted">
          <span className="min-w-0">{note}</span>
          {si && <span>{t("в СИ: {value}", { value: si })}</span>}
        </div>
      )}
      {field.message && field.level !== "ok" && (
        <p className={`mt-1 text-xs font-medium ${field.level === "invalid" ? "text-danger" : "text-warning"}`}>{t(field.message)}</p>
      )}
      {children}
    </li>
  );
}

/** Карточка «Как я понял» перед расчётом сборки (T80): значения с единицами СИ и «i», уровни ok / жёлтый / красный. */
export default function ConfirmCard({ card, product, busy, launching, onLaunch, onFix, pairCheck, onApplyAlternative, launchEstimate, conversationId }: Props) {
  // «Не спрашивать» хранится у пользователя (GET/PATCH /settings); пока ответа нет — skip_requested из карточки
  const settings = useGetSettingsQuery();
  const [updateSettings, update] = useUpdateSettingsMutation();
  const [local, setLocal] = useState<boolean | null>(null);
  const skip = local ?? settings.data?.skip_confirm_card ?? card.skip_requested;
  const skipSaving = update.isLoading;
  const onSkipChange = (value: boolean) => {
    setLocal(value);
    updateSettings({ skip_confirm_card: value }).unwrap().then(() => setLocal(null), () => setLocal(null));
  };
  const titleId = useId();
  const skipId = useId();
  return (
    <li className="mb-4 w-full">
      <section role="group" aria-labelledby={titleId} data-confirm-card data-status={card.status}
        className="rounded-2xl bg-card p-4 text-ink shadow-[0_8px_28px_rgb(0_0_0/0.08)] ring-1 ring-line">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={titleId} className="text-[15px] font-medium leading-snug">{t(card.title)}</h2>
          <span className="shrink-0 text-xs text-muted">{t("Ревизия {revision}", { revision: card.revision })}</span>
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-x-2">
          {card.fields.map((field) => <ConfirmRow key={field.key} field={field} product={product} />)}
        </ul>
        {card.blocking ? (
          <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger">
            <OctagonX aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {t("Запуск заблокирован: исправьте значения, отмеченные красным.")}
          </p>
        ) : card.status === "atypical" ? (
          <p className="mt-3 flex items-start gap-2 text-sm text-warning">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {t("Есть значения вне типичного диапазона. Проверьте их перед запуском.")}
          </p>
        ) : null}
        {card.message && !card.blocking && <p className="mt-2 text-xs text-muted">{t(card.message)}</p>}
        {launchEstimate?.estimate && <div className="mt-3"><LaunchEstimateBlock state={launchEstimate} /></div>}
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label htmlFor={skipId} className="flex cursor-pointer items-start gap-2 text-[13px] text-ink-2">
            <input id={skipId} type="checkbox" checked={skip} disabled={skipSaving} onChange={(event) => onSkipChange(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
            <span>
              {t("Не спрашивать")}
              <span className="block text-xs text-muted">{t("Карточка не появится, если все значения в типичном диапазоне")}</span>
            </span>
          </label>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={onFix} disabled={busy}
              className="flex-1 rounded-full bg-panel-2 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 sm:flex-none">
              {t("Исправить")}
            </button>
            {/* T132: вместо «Запустить» — CTA регистрации (гость) или тарифа (FREE) */}
            {!card.blocking && (
              <AccessSlot ui="launch"><button type="button" onClick={onLaunch} disabled={busy || launchEstimate?.blocked}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 sm:flex-none">
                <Check aria-hidden="true" className="h-4 w-4" />
                {launching ? t("Запуск…") : t("Запустить")}
              </button></AccessSlot>
            )}
          </div>
        </div>
      </section>
      {conversationId && (
        <DesignVariants conversationId={conversationId} draftRevision={card.revision} product={product} fields={card.fields} busy={busy || launching} />
      )}
      {pairCheck && <PairCheck check={pairCheck} busy={busy} onApply={(text) => onApplyAlternative?.(text)} />}
    </li>
  );
}
