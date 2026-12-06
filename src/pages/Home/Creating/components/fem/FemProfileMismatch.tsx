import { useEffect, useRef } from 'react';
import type { ConversationFem } from '../../hooks/useConversationFem';
import type { FemProfileChoice, FemProfileMismatch as Mismatch } from '../../../../../types/apiTypes/FemTypes';
import { getLang, t } from '../../../../../i18n/i18n';

function parse(raw: unknown): Mismatch | null {
  const detail = (raw && typeof raw === 'object' ? raw : {}) as Partial<Mismatch>;
  return typeof detail.thermal_profile_id === 'string' ? detail as Mismatch : null;
}

/** T187: 409 material_profile_mismatch. Вместо ошибки — понятный выбор: запустить FEM с профилем теплового
 *  расчёта версии. Повторного теплового расчёта с другим профилем в API нет, поэтому вторая кнопка не показывается —
 *  только подсказка, как сменить состояние материала в спецификации. */
export default function FemProfileMismatch({ fem, choice }: { fem: ConversationFem; choice: FemProfileChoice }) {
  const detail = parse(choice.detail);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  if (!detail) return null;
  const ru = getLang() === 'ru';
  const thermal = detail.thermal_profile_id;
  const message = (ru && detail.message) || (detail.thermal_profile_compatible
    ? t('Тепловой расчёт этой версии сделан для профиля {thermal}, а для FEM выбран {requested}. Чтобы вердикт не опирался на два разных состояния материала, расчёт не запущен.', { thermal, requested: detail.requested_profile_id ?? '—' })
    : t('Профиль теплового расчёта ({thermal}) не подходит к сплаву CAD. Расчёт не запущен.', { thermal }));
  const hint = (ru && detail.hint) || t('Чтобы считать с другим состоянием материала, смените его в спецификации в чате Лаборатории: версия пересоберётся вместе с тепловым расчётом, затем запустите FEM.');
  return (
    <li ref={ref} data-fem-profile-mismatch className="mb-4 w-full rounded-2xl bg-panel p-4 text-sm text-ink ring-1 ring-line/70">
      <h3 className="text-[15px] font-medium">
        {t('Профиль материала FEM и теплового расчёта · CAD v{version}', { version: choice.version })}{detail.material ? ` · ${detail.material}` : ''}
      </h3>
      <p className="mt-1 text-ink-2">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {detail.thermal_profile_compatible && (
          <button type="button" onClick={() => void fem.start(thermal)} disabled={!fem.canStart}
            className="rounded-full bg-accent-strong px-4 py-1.5 text-xs font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-40">
            {fem.starting ? t('Запуск FEM…') : t('Запустить с профилем теплового расчёта ({id})', { id: thermal })}
          </button>
        )}
        <button type="button" onClick={fem.closeProfileChoice} className="rounded-full bg-card px-4 py-1.5 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel-2">
          {t('Отмена')}
        </button>
      </div>
      <p data-fem-mismatch-hint className="mt-3 text-xs text-muted">{hint}</p>
    </li>
  );
}
