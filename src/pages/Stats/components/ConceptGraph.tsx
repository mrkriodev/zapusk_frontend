import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getLocale, t } from '../../../i18n/i18n';
import KnowledgeGraph from './KnowledgeGraph';
import { TYPE_COLOR, TYPE_LABEL, shortName, type ConceptType, type GraphData } from './graphModel';
import graphFixture from '../mock/knowledgeGraph.fixture';

/* Прототип T57: граф понятий по срезу ядра. Данные — фикстура, к API не привязано. */
const DATA: GraphData = graphFixture;

const COLLECTION_LABEL: Record<string, string> = {
  general: 'Общая инженерия',
  structural: 'Прочность',
  thermodynamics: 'Термодинамика',
  hydraulics: 'Гидравлика',
  geometry: 'Геометрия',
};
const DOMAIN_LABEL: Record<string, string> = {
  gasdynamics: 'газовая динамика',
  heat_transfer: 'теплообмен',
  hydraulics: 'гидравлика',
  structural: 'прочность',
  materials: 'материаловедение',
  additive: 'аддитивное производство',
  numerical: 'численные методы',
  propulsion: 'двигатели',
  thermochemistry: 'термохимия',
  geometry: 'геометрия и САПР',
};

const fmt = (v: number) => v.toLocaleString(getLocale());

export default function ConceptGraph() {
  const [selected, setSelected] = useState<string | null>(null);
  const node = selected ? DATA.nodes.find((n) => n.id === selected) ?? null : null;
  const related = !selected
    ? []
    : DATA.edges
        .filter((e) => e.source === selected || e.target === selected)
        .map((e) => ({ id: e.source === selected ? e.target : e.source, fragments: e.fragments }))
        .sort((a, b) => b.fragments - a.fragments)
        .map((r) => ({ ...r, node: DATA.nodes.find((n) => n.id === r.id)! }));
  const colTotal = node ? Object.values(node.collections).reduce((s, v) => s + v, 0) || 1 : 1;
  const meta = DATA.meta as { coverage?: number; fragments_scanned?: number; snapshot?: string };

  return (
    <section className="mt-12" aria-labelledby="concept-graph">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="concept-graph" className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t('Выберите концепт, чтобы изучить его роль')}</h2>
        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
          {t('Прототип · срез ядра {date}', { date: new Date(`${meta.snapshot ?? '2026-12-02'}T00:00:00Z`).toLocaleDateString(getLocale(), { timeZone: 'UTC' }) })}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_365px]">
        <div className="relative h-[400px] overflow-hidden rounded-2xl bg-panel sm:h-[540px]">
          <KnowledgeGraph data={DATA} selected={selected} onSelect={setSelected} />
          <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {(Object.keys(TYPE_LABEL) as ConceptType[]).map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLOR[k] }} />
                {t(TYPE_LABEL[k])}
              </span>
            ))}
            <span className="hidden sm:inline">{t('размер — число фрагментов, линия — совместные упоминания')}</span>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex-1 rounded-2xl bg-panel p-4">
            {node ? (
              <>
                <p className="flex items-center gap-2 text-xs font-medium" style={{ color: TYPE_COLOR[node.type] }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLOR[node.type] }} />
                  {t(TYPE_LABEL[node.type])} · {t(DOMAIN_LABEL[node.domain] ?? node.domain)}
                </p>
                <p className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-ink">{node.name_ru}</p>
                <p className="mt-0.5 text-sm text-muted">{node.name_en}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">{t('Фрагментов')}</dt><dd className="text-base font-medium tabular-nums text-ink">{fmt(node.fragments)}</dd></div>
                  <div><dt className="text-muted">{t('Источников')}</dt><dd className="text-base font-medium tabular-nums text-ink">{fmt(node.sources)}</dd></div>
                  <div><dt className="text-muted">{t('Связей')}</dt><dd className="text-base font-medium tabular-nums text-ink">{related.length}</dd></div>
                </dl>
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-sm text-muted">{t('Где встречается')}</p>
                  <div className="mt-2 space-y-1.5">
                    {Object.entries(node.collections).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[110px_1fr_48px] items-center gap-2 text-xs">
                        <span className="truncate text-ink-2">{t(COLLECTION_LABEL[k] ?? k)}</span>
                        <span className="h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-accent" style={{ width: `${(100 * v) / colTotal}%` }} /></span>
                        <span className="text-right tabular-nums text-muted">{Math.round((100 * v) / colTotal)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-sm text-muted">{t('Связанные концепты')} <span className="text-subtle">· {t('общих фрагментов')}</span></p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {related.slice(0, 8).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelected(r.id)}
                        className="flex items-center gap-1.5 rounded-lg bg-card px-2 py-1 text-xs text-ink-2 ring-1 ring-line transition-colors hover:text-ink hover:ring-line-strong"
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLOR[r.node.type] }} />
                        {shortName(r.node)}
                        <span className="tabular-nums text-muted">{fmt(r.fragments)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold tracking-tight text-subtle">{t('Концепт')}</p>
                <p className="mt-1 text-sm text-muted">{t('Нажмите на узел графа: покажем, где понятие встречается в ядре и с чем связано.')}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
                  <div><dt className="text-muted">{t('Понятий')}</dt><dd className="text-base font-medium tabular-nums text-ink">{DATA.nodes.length}</dd></div>
                  <div><dt className="text-muted">{t('Связей')}</dt><dd className="text-base font-medium tabular-nums text-ink">{DATA.edges.length}</dd></div>
                  <div><dt className="text-muted">{t('Покрытие')}</dt><dd className="text-base font-medium tabular-nums text-ink">{meta.coverage != null ? `${Math.round(meta.coverage * 100)}%` : '—'}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-muted">
                  {t('Связь — понятия упоминаются в одних и тех же фрагментах ядра чаще, чем случайно. Покрытие — доля фрагментов хотя бы с одним понятием из словаря.')}
                </p>
              </>
            )}
          </div>
          <Link to="/account/knowledge" className="flex items-center justify-center gap-2 rounded-full bg-accent px-4 py-3 text-[15px] font-medium text-white transition-colors hover:bg-accent-hover">
            <Plus className="h-[18px] w-[18px]" strokeWidth={1.8} />
            {t('Создать своё ядро')}
          </Link>
        </div>
      </div>
    </section>
  );
}
