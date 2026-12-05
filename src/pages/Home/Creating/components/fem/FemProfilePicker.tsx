import { useEffect, useRef, useState } from 'react';
import type { ConversationFem } from '../../hooks/useConversationFem';
import type { FemMaterialProfileOption, FemProfileChoice } from '../../../../../types/apiTypes/FemTypes';
import { getLang, getLocale, t } from '../../../../../i18n/i18n';

const mpa = (value: number | null | undefined) => value == null ? null : `${value.toLocaleString(getLocale(), { maximumFractionDigits: 1 })} ${t('МПа')}`;

/** Тело 409 material_profile_required → варианты; до zapusk #96 — только profile_id и condition, без default и свойств */
function parse(raw: unknown) {
  const detail = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const profiles = (Array.isArray(detail.profiles) ? detail.profiles as FemMaterialProfileOption[] : [])
    .filter((row) => row && typeof row.profile_id === 'string');
  const ids = profiles.map((row) => row.profile_id);
  // CU-05 — состояние теплового расчёта Лаборатории для CuCrZr (api.materials_catalog.DEFAULT_FOR_ALLOY)
  const defaultId = [detail.default_profile_id, profiles.find((row) => row.is_default)?.profile_id, 'CU-05']
    .find((id): id is string => typeof id === 'string' && ids.includes(id)) ?? ids[0] ?? '';
  return {
    profiles, defaultId,
    message: typeof detail.message === 'string' ? detail.message : null,
    material: typeof detail.material === 'string' ? detail.material : null,
  };
}

/** T151-2: у сплава несколько состояний (CU-01…CU-05) — от выбора зависят E и [σ], поэтому FEM ждёт явного выбора */
export default function FemProfilePicker({ fem, choice: request }: { fem: ConversationFem; choice: FemProfileChoice }) {
  const [choice] = useState(() => ({ ...request, ...parse(request.detail) }));
  const [selected, setSelected] = useState(choice.defaultId);
  const ref = useRef<HTMLLIElement>(null);
  // Окно появляется в ленте после нажатия кнопки внизу — показываем его, особенно на 390 px
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const name = `fem-profile-${choice.conversationId}-${choice.version}`;
  return (
    <li ref={ref} data-fem-profile-picker className="mb-4 w-full rounded-2xl bg-panel p-4 text-sm text-ink ring-1 ring-line/70">
      <form onSubmit={(event) => { event.preventDefault(); void fem.start(selected); }}>
        <fieldset>
          <legend className="text-[15px] font-medium">
            {t('Профиль материала для FEM · CAD v{version}', { version: choice.version })}{choice.material ? ` · ${choice.material}` : ''}
          </legend>
          <p className="mt-1 text-ink-2">
            {(getLang() === 'ru' && choice.message) || t('У материала несколько состояний: от выбора зависят модуль упругости и допустимое напряжение. Выберите профиль.')}
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {choice.profiles.map((row) => {
              const props = [
                row.strength_0_2_mpa != null ? `σ0,2 ${mpa(row.strength_0_2_mpa)}` : null,
                row.allowable_stress_mpa != null ? `[σ] ${mpa(row.allowable_stress_mpa)}` : null,
              ].filter(Boolean).join(' · ');
              return (
                <label key={row.profile_id} className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ${selected === row.profile_id ? 'bg-card ring-accent' : 'ring-line'}`}>
                  <input type="radio" name={name} value={row.profile_id} checked={selected === row.profile_id}
                    onChange={() => setSelected(row.profile_id)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-strong)]" />
                  <span className="min-w-0">
                    <span className="block font-medium break-words">
                      {row.profile_id} — {row.condition}
                      {row.profile_id === choice.defaultId && <span className="ml-2 rounded-full bg-panel-2 px-2 py-0.5 text-xs font-normal text-ink-2">{t('как в тепловом расчёте')}</span>}
                    </span>
                    {props && <span className="mt-0.5 block text-xs text-muted">{props}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" disabled={!fem.canStart || !selected} className="rounded-full bg-accent-strong px-4 py-1.5 text-xs font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-40">
            {fem.starting ? t('Запуск FEM…') : t('Запустить FEM с профилем {id}', { id: selected })}
          </button>
          <button type="button" onClick={fem.closeProfileChoice} className="rounded-full bg-card px-4 py-1.5 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel-2">
            {t('Отмена')}
          </button>
        </div>
      </form>
    </li>
  );
}
