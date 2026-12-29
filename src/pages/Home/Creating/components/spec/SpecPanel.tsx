import { useEffect, useMemo, useRef, useState } from 'react';
import LaunchEstimateBlock from "../../../../../lab/launch/LaunchEstimateBlock";
import DraftDna from "../../../../../lab/launch/DraftDna";
import type { LaunchEstimateState } from "../../../../../lab/launch/useLaunchEstimate";
import { AccessSlot } from '../../../../../access/lazy';
import { Check, Pencil, X } from 'lucide-react';
import type { CapabilityField, ProductCapability } from '../../../../../types/apiTypes/CapabilityTypes';
import type { DialogDraft, DialogGeneration } from '../../../../../types/apiTypes/DialogTypes';
import { t } from '../../../../../i18n/i18n';
import SelectBox from '../../../../../components/SelectBox';
import { booleanLabel, formatNumber, optionLabel, unitLabel } from '../../../../../utils/units';
import ParamLabel from '../../../../../glossary/ParamLabel';
import { blockReason, buildSpecView, clarificationText, numberProblem, RESET_CONDITIONS_TEXT } from './specModel';
import type { BlockReason, GroupId, SpecRow, SpecStatus, ValueStatus } from './specModel';

interface Props {
  product?: ProductCapability;
  engine?: ProductCapability;
  draft?: DialogDraft | null;
  generation?: DialogGeneration | null;
  /** Показать спецификацию: изделие выбрано и диалог начат. */
  started: boolean;
  launchedRevision?: number | null;
  latestVersion?: number | null;
  /** Диалог или генерация заняты: правки и запуск недоступны. */
  busy: boolean;
  activeTask: boolean;
  launching: boolean;
  notice?: string;
  error?: string | null;
  onLaunch: (draft: DialogDraft) => void;
  onClarify: (text: string) => boolean;
  /** T169: закрыть панель крестиком в правом верхнем углу. */
  onClose: () => void;
  /** C4: оценка запуска (кредиты по флагу, расход генерации, срок) и ДНК черновика */
  conversationId?: string | null;
  launchEstimate?: LaunchEstimateState;
}

const GROUP_TITLES: Record<GroupId, string> = {
  engine: 'Условия двигателя',
  dimensions: 'Размеры детали',
  additional: 'Дополнительно',
};
const VALUE_STATUS: Record<ValueStatus, { label: string; dot: string }> = {
  confirmed: { label: 'подтверждено', dot: 'bg-success' },
  proposed: { label: 'предложено системой', dot: 'bg-accent' },
  unset: { label: 'не задано', dot: 'bg-warning' },
  optional: { label: 'необязательно', dot: 'bg-subtle' },
  derived: { label: 'рассчитает система', dot: 'bg-accent' },
  not_applicable: { label: 'не требуется: деталь задана размерами', dot: 'bg-subtle' },
};

function reasonText(reason: BlockReason) {
  switch (reason.kind) {
    case 'fields': {
      const shown = reason.labels.slice(0, 4).join(', ');
      return reason.labels.length > 4 ? t('Не задано: {fields} и ещё {count}', { fields: shown, count: reason.labels.length - 4 }) : t('Не задано: {fields}', { fields: shown });
    }
    case 'question': return reason.text ? t('Ответьте на вопрос в диалоге: {question}', { question: reason.text }) : t('Ответьте на вопрос в диалоге');
    case 'style': return t('Выберите вариант формы в диалоге');
    case 'unknown': return t('Заполните недостающие параметры в диалоге или в списке');
  }
}

function statusLabel(status: SpecStatus) {
  switch (status.kind) {
    case 'draft': return { text: t('Черновик'), dot: 'bg-subtle' };
    case 'ready': return { text: t('Готова к запуску'), dot: 'bg-accent' };
    case 'confirmed': return { text: t('Подтверждена r{revision}', { revision: status.revision }), dot: 'bg-success' };
    case 'modified': return { text: status.version != null ? t('Изменена после модели v{version}', { version: status.version }) : t('Изменена после модели'), dot: 'bg-warning' };
  }
}

function hint(field: CapabilityField) {
  // T189: варианты словами (Ethanol → этанол), числа с десятичной запятой, единица — как в остальной Лаборатории
  if (field.options?.length) return field.options.map((option) => optionLabel(field.key, option, field.option_labels)).join(', ');
  if (field.minimum != null || field.maximum != null) {
    const label = unitLabel(field.unit);
    const unit = label ? ` ${label}` : '';
    const min = field.minimum != null ? formatNumber(field.minimum) : null;
    const max = field.maximum != null ? formatNumber(field.maximum) : null;
    if (min != null && max != null) return `${min}–${max}${unit}`;
    return min != null ? `${t('От {value}', { value: min })}${unit}` : `${t('До {value}', { value: max ?? '' })}${unit}`;
  }
  return null;
}

// Как у «Нового объекта» и 3D-просмотра: тёмный кружок 28 px (фон по content-box), зона касания 40 px
const CloseButton = ({ onClose }: { onClose: () => void }) =>
  <button type="button" onClick={onClose} aria-label={t('Закрыть')} className="absolute right-1.5 top-1.5 h-10 w-10 rounded-full bg-ink-2 bg-clip-content p-1.5 text-surface transition-colors hover:bg-ink">
    <X aria-hidden className="m-auto h-4 w-4" />
  </button>;

function Editor({ row, disabled, onSave, onCancel }: { row: SpecRow; disabled: boolean; onSave: (raw: string) => void; onCancel: () => void }) {
  const { field } = row;
  const initial = row.value == null ? '' : typeof row.value === 'object' ? JSON.stringify(row.value) : String(row.value);
  const choice = field.type === 'boolean' || Boolean(field.options?.length);
  const [raw, setRaw] = useState(field.type === 'boolean' ? (row.value === true ? 'true' : row.value === false ? 'false' : '') : initial);
  const problem = numberProblem(field, raw);
  const empty = !raw.trim();
  const messages = {
    nan: t('Введите число'),
    integer: t('Введите целое число'),
    min: t('Не меньше {value}', { value: field.minimum ?? '' }),
    max: t('Не больше {value}', { value: field.maximum ?? '' }),
  };
  const id = `spec-edit-${field.key}`;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  const save = () => { if (!disabled && !problem && !empty) onSave(raw); };
  const inputClass = 'min-w-0 flex-1 rounded-lg bg-card px-3 py-2 text-sm text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent';
  return <div ref={box} className="mt-2 scroll-mb-3 rounded-xl bg-card p-2.5 ring-1 ring-line" onKeyDown={(event) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); }
  }}>
    <label htmlFor={id} className="sr-only">{field.label}</label>
    <div className="flex items-center gap-2">
      {choice ? (
        <SelectBox variant="compact" id={id} autoFocus value={raw} onChange={(event) => setRaw(event.target.value)} wrapperClassName="min-w-0 flex-1" className="!rounded-lg">
          <option value="" disabled>{t('Выберите значение')}</option>
          {field.type === 'boolean'
            ? <><option value="true">{booleanLabel(field.key, true)}</option><option value="false">{booleanLabel(field.key, false)}</option></>
            : field.options?.map((option) => <option key={option} value={option}>{optionLabel(field.key, option, field.option_labels)}</option>)}
        </SelectBox>
      ) : (
        <input id={id} autoFocus value={raw} onChange={(event) => setRaw(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } }}
          type={field.type === 'number' || field.type === 'integer' ? 'number' : 'text'}
          inputMode={field.type === 'integer' ? 'numeric' : field.type === 'number' ? 'decimal' : undefined}
          step={field.type === 'integer' ? 1 : 'any'}
          min={field.minimum ?? undefined} max={field.maximum ?? undefined}
          aria-invalid={Boolean(problem && !empty)} aria-describedby={problem && !empty ? `${id}-error` : undefined}
          className={inputClass} />
      )}
      {field.unit && <span className="shrink-0 text-sm text-ink-2">{unitLabel(field.unit)}</span>}
    </div>
    {problem && !empty && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">{messages[problem]}</p>}
    <div className="mt-2 flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-full bg-panel-2 px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-panel-3">{t('Отмена')}</button>
      <button type="button" onClick={save} disabled={disabled || Boolean(problem) || empty} className="rounded-full bg-accent-strong px-3.5 py-1.5 text-xs font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-50">{t('Отправить в диалог')}</button>
    </div>
  </div>;
}

function Row({ row, product, editing, busy, onEdit, onSave, onCancel }: { row: SpecRow; product: string; editing: boolean; busy: boolean; onEdit: () => void; onSave: (raw: string) => void; onCancel: () => void }) {
  const { field, display, status, attention } = row;
  const meta = VALUE_STATUS[status];
  const range = hint(field);
  const locked = busy && !editing;
  const toggle = () => { if (!locked) (editing ? onCancel : onEdit)(); };
  // Строка нажимается целиком, как раньше; кнопка правки — справа, а «i» у названия — отдельная кнопка (T76)
  return <li className={`rounded-xl px-3 py-2.5 ${attention ? 'bg-warning-soft ring-1 ring-warning/40' : 'bg-card ring-1 ring-line/70'}`}>
    <div onClick={toggle} className={`group flex w-full items-start gap-3 text-left ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <span className="min-w-0 flex-1">
        <ParamLabel className="block break-words text-[13px] leading-snug text-ink" label={field.label} glossaryKey={field.key} product={product} unit={field.unit} nameTap={false} />
        <span className={`mt-1 flex items-center gap-1.5 text-xs ${attention ? 'text-warning' : 'text-ink-2'}`}>
          <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />{t(meta.label)}
        </span>
        {range && <span className="mt-0.5 block break-words text-xs text-muted">{range}</span>}
      </span>
      <button type="button" disabled={locked} aria-expanded={editing} aria-label={t('Изменить «{name}»', { name: field.label })}
        onClick={(event) => { event.stopPropagation(); toggle(); }}
        className="flex max-w-[48%] shrink-0 items-start gap-1.5 rounded-md text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed">
        <span className={`break-words text-right text-[13px] font-medium leading-snug ${display == null ? 'text-muted' : 'text-ink'}`}>
          {display == null ? '—' : `${display}${unitLabel(field.unit) ? ` ${unitLabel(field.unit)}` : ''}`}
        </span>
        <Pencil aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted opacity-60 group-hover:opacity-100" />
      </button>
    </div>
    {editing && <Editor row={row} disabled={busy} onSave={onSave} onCancel={onCancel} />}
  </li>;
}

export default function SpecPanel({ product, engine, draft, generation, started, launchedRevision, latestVersion, busy, activeTask, launching, notice, error, onLaunch, onClarify, onClose, conversationId, launchEstimate }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const yes = t('Да'), no = t('Нет');
  const view = useMemo(() => product && draft
    ? buildSpecView({ product, engine, draft, generation, launchedRevision, latestVersion, yes, no })
    : null, [product, engine, draft, generation, launchedRevision, latestVersion, yes, no]);

  if (!started || !product || !draft || !view) {
    return <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
      <CloseButton onClose={onClose} />
      <p className="text-sm font-medium text-ink">{t('Спецификация')}</p>
      <p className="mt-2 max-w-72 text-sm leading-relaxed text-ink-2">{t('Спецификация появится после выбора изделия и первого сообщения')}</p>
    </div>;
  }

  const status = statusLabel(view.status);
  const percent = view.required ? Math.round((view.filled / view.required) * 100) : 100;
  const canLaunch = Boolean(draft.ready_to_generate) && !activeTask && !busy && !launchEstimate?.blocked;
  const builtFromModel = view.status.kind === 'confirmed' && draft.base_version != null && draft.base_version === latestVersion && !activeTask;
  const blocked = blockReason(draft, product.fields ?? []);
  const reason = activeTask ? t('Дождитесь завершения текущей генерации')
    : blocked ? reasonText(blocked) : null;

  return <div className="flex min-h-0 flex-1 flex-col">
    <header className="shrink-0 border-b border-line px-4 pb-3 pr-12 pt-3">
      <CloseButton onClose={onClose} />
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('Спецификация')}</p>
      <h2 className="mt-1 break-words text-[17px] font-medium leading-snug text-ink">{product.label}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-2.5 py-1 font-medium text-ink ring-1 ring-line">
          <span aria-hidden className={`h-2 w-2 rounded-full ${status.dot}`} />{status.text}
        </span>
        <span className="text-ink-2" data-spec-revision>{t('Ревизия {revision}', { revision: draft.revision })}</span>
        {/* T189: после сборки бэкенд подтягивает черновик к модели (worker, T151-8) — ревизия +1 без действий
            пользователя. Поясняем, откуда новый номер, чтобы он не «прыгал» молча. */}
        {builtFromModel && <span className="w-full text-muted" data-spec-revision-note title={t('После сборки в черновик записываются значения, рассчитанные для модели; поэтому номер ревизии вырос без ваших правок.')}>
          {t('Дополнена значениями модели v{version}', { version: draft.base_version ?? '' })}
        </span>}
      </div>
      <div className="mt-3">
        <p className="text-xs text-ink-2">{t('Заполнено {filled} из {total} обязательных', { filled: view.filled, total: view.required })}</p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-valuemin={0} aria-valuemax={view.required} aria-valuenow={view.filled} aria-label={t('Заполнение обязательных параметров')}>
          <div className={`h-full rounded-full ${percent === 100 ? 'bg-success' : 'bg-accent'}`} style={{ width: `${percent}%` }} />
        </div>
      </div>
    </header>

    <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
      {view.mode && <div className="mb-3 rounded-xl bg-panel px-3 py-2.5 text-xs text-ink-2" data-spec-mode={view.mode}>
        <p className="text-[13px] font-medium text-ink">{view.mode === 'dimensions' ? t('Деталь задана размерами') : t('Деталь задана условиями двигателя')}</p>
        <p className="mt-0.5 leading-relaxed">{view.mode === 'dimensions'
          ? t('Чтобы система посчитала размеры, задайте любое из условий двигателя: набор обязательных полей изменится.')
          : t('Обязательны условия двигателя; размеры, которые вы не указали, посчитает система.')}</p>
        {view.mode === 'conditions' && <button type="button" disabled={busy} onClick={() => onClarify(RESET_CONDITIONS_TEXT)}
          title={t('Условия двигателя и материал будут сброшены, размеры останутся')}
          className="mt-1.5 rounded-full bg-panel-2 px-3 py-1.5 font-medium text-ink ring-1 ring-line hover:bg-panel-3 disabled:opacity-50">{t('Задать размерами')}</button>}
      </div>}
      {view.groups.map((group) => <section key={group.id} className="mb-4 last:mb-1">
        <h3 className="mb-2 text-sm font-medium text-ink">{t(view.mode === 'dimensions' && group.id === 'additional' ? 'Материал' : GROUP_TITLES[group.id])}</h3>
        <ul className="space-y-1.5">
          {group.rows.map((row) => <Row key={row.field.key} row={row} product={product.id} busy={busy} editing={editing === row.field.key}
            onEdit={() => setEditing(row.field.key)} onCancel={() => setEditing(null)}
            onSave={(raw) => { if (onClarify(clarificationText(row.field, raw))) setEditing(null); }} />)}
        </ul>
      </section>)}
    </div>

    <footer className="shrink-0 border-t border-line px-4 pb-4 pt-3">
      {notice && <p role="status" className="mb-2 text-xs text-warning">{notice}</p>}
      {error && <p role="alert" className="mb-2 text-xs text-danger">{error}</p>}
      {launchEstimate?.estimate && <div className="mb-2.5 space-y-2">
        <LaunchEstimateBlock state={launchEstimate} compact />
        {conversationId && launchEstimate.estimate.dna_checksum && <DraftDna conversationId={conversationId} checksum={launchEstimate.estimate.dna_checksum} revision={launchEstimate.estimate.draft_revision} />}
      </div>}
      <AccessSlot ui="launch" wide><button type="button" disabled={!canLaunch || launching} onClick={() => onLaunch(draft)}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-ink-2">
        <Check aria-hidden className="h-4 w-4" />{launching ? t('Запуск…') : t('Подтвердить и запустить')}
      </button></AccessSlot>
      {!canLaunch && !launching && reason && <p className="mt-2 text-center text-xs text-ink-2">{reason}</p>}
    </footer>
  </div>;
}
