import { useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { AlertTriangle, Plus, RotateCw, Waypoints } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getLang, getLocale, t } from '../../../i18n/i18n';
import { useGetKnowledgeGraphQuery } from '../../../api/repository/KnowledgeApi';
import KnowledgeGraph from './KnowledgeGraph';
import { TYPE_COLOR, TYPE_LABEL, nodeAltName, nodeName, shortName, type ConceptType, type GraphData } from './graphModel';
import MathText from '../../../math/MathText';

/* Граф кластеров ядра: GET /knowledge/graph — ночной срез, только агрегаты (без текстов и файлов). */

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
  general: 'общая инженерия',
};

const fmt = (v: number) => v.toLocaleString(getLocale());

/* Заглушка поля графа: загрузка, пустой срез, ошибка */
function GraphState({ kind, onRetry }: { kind: 'loading' | 'empty' | 'error' | 'prerender'; onRetry?: () => void }) {
  const text = {
    loading: t('Загружаем граф кластеров…'),
    empty: t('Граф ещё не построен: первый срез появится после ночного пересчёта ядра знаний.'),
    error: t('Сервер графа сейчас недоступен. Граф появится, когда он ответит.'),
    prerender: t('Граф кластеров строится по ночному срезу ядра знаний и загружается при открытии страницы.'),
  }[kind];
  const Icon = kind === 'error' ? AlertTriangle : Waypoints;
  return (
    <div className="absolute inset-0 flex items-center justify-center p-6" role={kind === 'error' ? 'alert' : 'status'}>
      <div className="max-w-sm rounded-2xl bg-card/90 p-4 text-center shadow-sm ring-1 ring-line">
        <Icon className={`mx-auto h-5 w-5 ${kind === 'error' ? 'text-warning' : 'text-muted'} ${kind === 'loading' ? 'animate-pulse' : ''}`} strokeWidth={1.7} />
        <p className="mt-2 text-sm text-ink-2">{text}</p>
        {kind === 'error' && onRetry && (
          <button type="button" onClick={onRetry} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-panel px-3 py-1.5 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:ring-line-strong">
            <RotateCw className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t('Повторить')}
          </button>
        )}
      </div>
    </div>
  );
}

const EMPTY: GraphData = { meta: null, nodes: [], edges: [] };

export default function ConceptGraph() {
  // Как у статистики (T170): при пререндере граф не запрашиваем — срез, числа и имена узлов в HTML не зашиваем
  const [prerender] = useState(() => typeof window !== 'undefined' && !!window.__PRERENDER__);
  const { data: api, isLoading, isError, refetch } = useGetKnowledgeGraphQuery(prerender ? skipToken : undefined);
  const lang = getLang();
  const DATA: GraphData = api ?? EMPTY;
  const state: 'loading' | 'empty' | 'error' | 'ok' | 'prerender' = prerender ? 'prerender' : isLoading ? 'loading' : isError && !api ? 'error' : DATA.nodes.length ? 'ok' : 'empty';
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
  const meta = DATA.meta ?? {};
  const snapshot = meta.snapshot
    ? new Date(`${meta.snapshot}T00:00:00Z`).toLocaleDateString(getLocale(), { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  return (
    <section className="mt-12" aria-labelledby="concept-graph">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="concept-graph" className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t('Выберите кластер, чтобы изучить его роль')}</h2>
        {snapshot && (
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-text">
            {t('Срез ядра {date}', { date: snapshot })}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_365px]">
        <div className="relative h-[400px] overflow-hidden rounded-2xl bg-panel sm:h-[540px]">
          {state === 'ok' ? (
            <KnowledgeGraph data={DATA} selected={selected} onSelect={setSelected} />
          ) : (
            <GraphState kind={state} onRetry={() => void refetch()} />
          )}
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
                <MathText text={nodeName(node, lang)} className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-ink" />
                <MathText text={nodeAltName(node, lang)} className="mt-0.5 text-sm text-muted" />
                {node.rare && (
                  <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text" title={t('Кластер ядра ZAPUSK: показан от {n} фрагментов, ниже общего порога графа.', { n: meta.rare_min_fragments ?? 3 })}>
                    {t('редкое')}
                    <span className="font-normal">· {t('ядро ZAPUSK, от {n} фрагментов', { n: meta.rare_min_fragments ?? 3 })}</span>
                  </p>
                )}
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">{t('Фрагментов')}</dt><dd className="text-base font-medium tabular-nums text-ink">{fmt(node.fragments)}</dd></div>
                  <div><dt className="text-muted">{t('Источников')}</dt><dd className="text-base font-medium tabular-nums text-ink">{fmt(node.sources)}</dd></div>
                  <div><dt className="text-muted">{t('Связей')}</dt><dd className="text-base font-medium tabular-nums text-ink">{related.length}</dd></div>
                </dl>
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-sm text-muted">{t('Где встречается')}</p>
                  <div className="mt-2 space-y-1.5">
                    {Object.entries(node.collections).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[132px_1fr_40px] items-center gap-2 text-xs">
                        <span className="truncate text-ink-2">{t(COLLECTION_LABEL[k] ?? k)}</span>
                        <span className="h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-accent" style={{ width: `${(100 * v) / colTotal}%` }} /></span>
                        <span className="text-right tabular-nums text-muted">{Math.round((100 * v) / colTotal)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-sm text-muted">{t('Связанные кластеры')} <span className="text-subtle">· {t('общих фрагментов')}</span></p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {related.slice(0, 8).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelected(r.id)}
                        className="flex items-center gap-1.5 rounded-lg bg-card px-2 py-1 text-xs text-ink-2 ring-1 ring-line transition-colors hover:text-ink hover:ring-line-strong"
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLOR[r.node.type] }} />
                        {shortName(r.node, lang)}
                        <span className="tabular-nums text-muted">{fmt(r.fragments)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold tracking-tight text-subtle">{t('Кластер')}</p>
                <p className="mt-1 text-sm text-muted">{t('Нажмите на узел графа: покажем, где кластер встречается в ядре и с чем связан.')}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
                  <div><dt className="text-muted">{t('Кластеров')}</dt><dd className="text-base font-medium tabular-nums text-ink">{state === 'ok' ? DATA.nodes.length : '—'}</dd></div>
                  <div><dt className="text-muted">{t('Связей')}</dt><dd className="text-base font-medium tabular-nums text-ink">{state === 'ok' ? DATA.edges.length : '—'}</dd></div>
                  <div><dt className="text-muted">{t('Покрытие')}</dt><dd className="text-base font-medium tabular-nums text-ink">{meta.coverage != null ? `${Math.round(meta.coverage * 100)}%` : '—'}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-muted">
                  {t('Связь — кластеры упоминаются в одних и тех же фрагментах ядра чаще, чем случайно. Покрытие — доля фрагментов хотя бы с одним кластером из словаря.')}
                </p>
              </>
            )}
          </div>
          <Link to="/account/knowledge" className="flex items-center justify-center gap-2 rounded-full bg-accent-strong px-4 py-3 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
            <Plus className="h-[18px] w-[18px]" strokeWidth={1.8} />
            {t('Создать своё ядро')}
          </Link>
        </div>
      </div>
    </section>
  );
}
