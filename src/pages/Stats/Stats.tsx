import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, BookMarked, Brain, CalendarPlus, ChevronDown, FolderTree, Plus, ServerOff, Sigma, Waypoints } from 'lucide-react';
import { Link } from 'react-router-dom';
import Layout from '../../components/Layout';
import KnowledgeChat from './KnowledgeChat';
import { getLocale, t } from '../../i18n/i18n';
import { useGetKnowledgeStatsQuery, type KnowledgeSeriesPoint, type KnowledgeStats } from '../../api/repository/KnowledgeApi';
import GrowthChart, { type GrowthMarker } from './components/GrowthChart';

const COLLECTION_NAME: Record<string, string> = {
  general: 'Общая инженерия',
  structural: 'Прочность и конструкции',
  thermodynamics: 'Термодинамика',
  hydraulics: 'Гидравлика',
  geometry: 'Геометрия',
};
const COLLECTION_ORDER = ['general', 'structural', 'thermodynamics', 'hydraulics', 'geometry'];

type CollectionRow = { key: string; points: number | null; latex: number | null; sources: number | null };

/* Последний успешный ответ API — показываем его с датой, если сервер статистики недоступен (ТЗ 12.10.2) */
const CACHE_KEY = 'zapusk.knowledgeStats.v1';

function readCache(): KnowledgeStats | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as KnowledgeStats;
    return v && Array.isArray(v.collections) && typeof v.updated_at === 'string' ? v : null;
  } catch {
    return null;
  }
}

function writeCache(v: KnowledgeStats) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(v));
  } catch {
    /* переполнение или запрет хранилища — не критично */
  }
}

const dataDate = (v: KnowledgeStats) => v.data_updated_at ?? v.updated_at;

type Metric = {
  icon: LucideIcon;
  label: string;
  value: number | null;
  sub: string;
  info: { what: string; how: string; read: string };
};

function buildMetrics(v: { sources_total: number | null; points_total: number | null; collections: number | null; latex_chunks: number | null; sources_added_30d: number | null }): Metric[] {
  return [
    {
      icon: BookMarked, label: 'Источников', value: v.sources_total, sub: 'документов в ядре знаний',
      info: {
        what: 'Сколько разных документов загружено в ядро знаний: книги, статьи, стандарты, отчёты.',
        how: 'Количество источников, которые сейчас участвуют в поиске, без повторов.',
        read: 'Больше источников — шире охват тем. Это количество, а не оценка качества.',
      },
    },
    {
      icon: Waypoints, label: 'Фрагментов в индексе', value: v.points_total, sub: 'фрагментов для поиска',
      info: {
        what: 'Фрагменты текста, на которые разбиты документы для поиска.',
        how: 'Сумма фрагментов (points) во всех коллекциях векторной базы.',
        read: 'Чем больше фрагментов, тем точнее поиск находит нужное место в документе.',
      },
    },
    {
      icon: FolderTree, label: 'Коллекций', value: v.collections, sub: 'инженерных разделов',
      info: {
        what: 'Тематические разделы, по которым разложены документы.',
        how: 'Количество коллекций в векторной базе.',
        read: 'Коллекции помогают искать в нужной инженерной области.',
      },
    },
    {
      icon: Sigma, label: 'Фрагментов с LaTeX', value: v.latex_chunks, sub: 'фрагментов с формулами',
      info: {
        what: 'Фрагменты, в которых есть математические формулы в LaTeX.',
        how: 'Количество фрагментов с LaTeX-разметкой по всем коллекциям.',
        read: 'Показывает, сколько расчётного материала доступно ИИ-инженеру.',
      },
    },
    {
      icon: CalendarPlus, label: 'Добавлено за 30 дней', value: v.sources_added_30d, sub: 'новых публичных источников',
      info: {
        what: 'Сколько публичных источников вошло в ядро за последние 30 дней — те же, что в списке «Последние источники».',
        how: 'Публичные источники, впервые добавленные за 30 дней и до сих пор участвующие в поиске. Переиндексация не считается добавлением; внутренние источники и личные ядра фабрикантов не входят.',
        read: 'Показывает, как быстро растёт ядро знаний.',
      },
    },
  ];
}

const fmt = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString(getLocale()));
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
const fmtRange = (from: string, to: string) => {
  const f = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const a = new Date(`${from}T00:00:00Z`);
  return from === to ? f.format(a) : f.formatRange(a, new Date(`${to}T00:00:00Z`));
};
const fmtDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });
const fmtQ = (v: number) => v.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtCompact = (v: number) => (Math.abs(v) >= 10000 ? new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(v) : Math.round(v).toLocaleString(getLocale()));

function NoBackend({ text, className = '' }: { text: string; className?: string }) {
  return (
    <p role="status" className={`flex items-start gap-2 text-sm text-ink-2 ${className}`}>
      <ServerOff className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.7} />
      <span>{text}</span>
    </p>
  );
}

function InfoTip({ info }: { info: Metric['info'] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div ref={ref} className="absolute right-3 top-3" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={t("Что означает показатель")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-surface transition-colors hover:bg-ink-2"
      >
        ?
      </button>
      {open && (
        <div role="tooltip" className="absolute right-0 top-7 z-30 w-72 rounded-2xl bg-card p-4 text-[13px] leading-snug shadow-[0_12px_40px_rgb(0_0_0/0.14)] ring-1 ring-line">
          <p className="text-ink">{t(info.what)}</p>
          <p className="mt-3 font-medium text-ink">{t("Как считается")}</p>
          <p className="text-muted">{t(info.how)}</p>
          <p className="mt-3 font-medium text-ink">{t("Как читать")}</p>
          <p className="text-muted">{t(info.read)}</p>
        </div>
      )}
    </div>
  );
}

/* Пустой каркас графа концептов: та же раскладка, что в дизайне, без данных */
function GraphSkeleton() {
  const node = 'absolute h-11 rounded-xl bg-panel-3/80';
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 opacity-70">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 720 340" preserveAspectRatio="none" fill="none" strokeWidth="1.2" style={{ stroke: "var(--color-line-strong)" }}>
        <path d="M95 75 V230" />
        <path d="M140 250 H370" />
        <path d="M420 85 V125 Q420 135 430 135 H660 Q670 135 670 125 V85" />
        <path d="M545 135 V160" />
        <path d="M545 205 V250 H400" />
      </svg>
      <div className={`${node} left-[5%] top-[16%] w-[13%]`} />
      <div className={`${node} left-[5%] top-[66%] w-[14%]`} />
      <div className={`${node} left-[53%] top-[12%] w-[13%]`} />
      <div className={`${node} left-[85%] top-[12%] w-[10%]`} />
      <div className={`${node} left-[69%] top-[46%] w-[13%]`} />
      <div className={`${node} left-[46%] top-[76%] w-[13%]`} />
    </div>
  );
}

/* Подпись периода — по фактическому диапазону ряда, а не «за 90 дней» */
function PeriodNote({ series, missing, missingLabel }: { series: KnowledgeSeriesPoint[]; missing: number; missingLabel: string }) {
  if (!series.length) return null;
  return (
    <p className="mt-0.5 text-xs text-muted">
      {fmtRange(series[0].day, series[series.length - 1].day)}
      {missing > 0 ? ` · ${t(missingLabel, { n: missing })}` : ''}
    </p>
  );
}

function CoreGrowth({ stats, unavailable }: { stats: KnowledgeStats | undefined; unavailable: boolean }) {
  const series = stats?.quality?.series ?? [];
  const recent = stats?.recent_public_sources ?? [];
  const k = stats?.quality?.top_k ?? 5;
  const queries = stats?.quality?.queries ?? null;
  const measuredAt = stats?.quality?.measured_at ?? null;
  // Старый ответ без флагов: срез есть, если есть число; замер — если есть hit@k
  const hasSnap = (p: KnowledgeSeriesPoint) => p.snapshot ?? p.points_total != null;
  const measured = (p: KnowledgeSeriesPoint) => (p.quality_measured ?? p.hit_at_k != null) && p.hit_at_k != null;
  const noSnap = series.filter((p) => !hasSnap(p)).length;
  const noEval = series.filter((p) => !measured(p)).length;
  // Смена контрольного набора: метка на первом замере новой версии
  const markers: GrowthMarker[] = [];
  let prevVersion: string | null = null;
  for (const p of series) {
    if (!measured(p) || !p.dataset_version) continue;
    if (prevVersion && p.dataset_version !== prevVersion) {
      markers.push({
        day: p.day,
        label: p.queries ? t('новый контрольный набор ({n} вопросов)', { n: p.queries }) : t('новый контрольный набор'),
        hint: t('С {date} качество меряется на другом наборе вопросов: значения до и после несопоставимы. Изменение hit@k — из-за смены набора, а не поиска.', { date: fmtDay(p.day) }),
      });
    }
    prevVersion = p.dataset_version;
  }
  return (
    <section className="mt-12" aria-labelledby="core-growth">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="core-growth" className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t('Развитие ядра')}</h2>
        {stats && <p className="text-xs text-muted">{t('Обновлено {date}', { date: fmtDateTime(dataDate(stats)) })}</p>}
      </div>
      {unavailable || !stats ? (
        <div className="rounded-2xl bg-panel p-5">
          <NoBackend text={unavailable ? t('Сервер статистики сейчас недоступен. График роста и последние источники появятся, когда он ответит.') : t('Загружаем статистику…')} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_365px]">
          <div className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div className="min-w-0 rounded-2xl bg-panel p-4">
              <p className="text-sm font-medium text-ink">{t('Фрагментов в индексе')}</p>
              <PeriodNote series={series} missing={noSnap} missingLabel="дней без среза: {n}" />
              <div className="mt-3">
                {series.some((p) => p.points_total != null) ? (
                  <GrowthChart label={t('Фрагментов в индексе по дням')} data={series.map((p) => ({ day: p.day, value: hasSnap(p) ? p.points_total : null }))} format={fmtCompact} />
                ) : (
                  <p className="py-10 text-center text-sm text-muted">{t('Пока нет ежедневных срезов')}</p>
                )}
              </div>
            </div>
            <div className="min-w-0 rounded-2xl bg-panel p-4">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium text-ink">{t('Качество поиска')} · hit@{k}</p>
                {stats.quality?.hit_at_k != null && <span className="text-lg font-semibold tabular-nums text-ink">{fmtQ(stats.quality.hit_at_k)}</span>}
              </div>
              {measuredAt && (
                <p className="mt-0.5 text-xs text-muted">
                  {stats.quality?.mrr != null ? `MRR ${fmtQ(stats.quality.mrr)} · ` : ''}
                  {t('замер {date}', { date: fmtDateTime(measuredAt) })}
                </p>
              )}
              <PeriodNote series={series} missing={noEval} missingLabel="дней без замера: {n}" />
              <div className="mt-3">
                {series.some(measured) ? (
                  <GrowthChart label={t('Качество поиска по дням')} data={series.map((p) => ({ day: p.day, value: measured(p) ? p.hit_at_k : null, group: p.dataset_version ?? null }))} format={fmtQ} color="var(--color-success)" markers={markers} />
                ) : (
                  <p className="py-10 text-center text-sm text-muted">{t('Оценок качества ещё не было')}</p>
                )}
              </div>
              <p className="mt-3 border-t border-line pt-3 text-xs leading-snug text-muted">
                {queries
                  ? t('Как считается: контрольный набор из {n} вопросов по разделам ядра. hit@{k} — доля вопросов, для которых среди первых {k} найденных фрагментов есть фрагмент из ожидаемого источника; MRR — среднее 1/место первого такого фрагмента. Замер — каждую ночь и после добавления источника; в дни без замера точки нет.', { n: queries, k })
                  : t('Как считается: hit@{k} — доля контрольных вопросов, для которых среди первых {k} найденных фрагментов есть фрагмент из ожидаемого источника; MRR — среднее 1/место первого такого фрагмента. Замер — каждую ночь и после добавления источника; в дни без замера точки нет.', { k })}
              </p>
            </div>
          </div>
          <div className="rounded-2xl bg-panel p-4">
            <p className="text-sm font-medium text-ink">{t('Последние источники')}</p>
            {recent.length ? (
              <ul className="mt-3 divide-y divide-line">
                {recent.slice(0, 6).map((src) => (
                  <li key={`${src.title}-${src.activated_at}`} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="break-words text-sm leading-snug text-ink">{src.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {t(COLLECTION_NAME[src.domain] ?? src.domain)}
                      {src.year ? ` · ${src.year}` : ''} · {t('добавлен {date}', { date: fmtDate(src.activated_at) })}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">{t('Новых публичных источников пока нет')}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default function Stats() {
  const { data, isError, isLoading } = useGetKnowledgeStatsQuery();
  const fresh = !!data && !isError && data.status !== 'unavailable';
  const [cached] = useState(readCache);
  useEffect(() => {
    if (fresh && data) writeCache(data);
  }, [fresh, data]);
  // Сервер не ответил или ответил «unavailable» — последние известные значения из кэша браузера
  const offline = !isLoading && !fresh;
  const view: KnowledgeStats | undefined = fresh ? data : cached ?? undefined;
  const rows: CollectionRow[] = view
    ? [...view.collections]
        .sort((a, b) => COLLECTION_ORDER.indexOf(a.key) - COLLECTION_ORDER.indexOf(b.key))
        .map((c) => ({ key: c.key, points: c.points, latex: c.latex, sources: c.sources }))
    : COLLECTION_ORDER.map((key) => ({ key, points: null, latex: null, sources: null }));
  const totalPoints = rows.reduce((sum, c) => sum + (c.points ?? 0), 0) || 1;
  const sourcesSum = rows.reduce((sum, c) => sum + (c.sources ?? 0), 0);
  const metrics = buildMetrics(
    view
      ? { sources_total: view.sources_total, points_total: view.points_total, collections: view.collections.length, latex_chunks: view.latex_chunks, sources_added_30d: view.sources_added_30d }
      : { sources_total: null, points_total: null, collections: null, latex_chunks: null, sources_added_30d: null },
  );
  return (
    <Layout
      title={t("Ядро знаний")}
      actions={
        <Link to="/account/knowledge" className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover">
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          <span className="hidden sm:inline">{t("Создать своё ядро")}</span>
        </Link>
      }
    >
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-[1136px]">
          {/* Заголовок и вопрос ИИ-инженеру */}
          <section className="pb-12 pt-6 text-center sm:pt-10">
            <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[40px]">{t("Инженерия, основанная на знаниях")}</h1>
            <p className="mt-2 text-[15px] text-muted sm:text-lg">{t("Связанное ядро законов, материалов и инженерных знаний")}</p>

            <KnowledgeChat />
          </section>

          {/* Показатели */}
          <section>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t("Зрелость платформы")}</h2>
              {offline && (
                <p role="status" className="flex items-center gap-1.5 text-xs text-warning">
                  <ServerOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  {view
                    ? t('Сервер статистики недоступен — последние известные данные на {date}', { date: fmtDateTime(dataDate(view)) })
                    : t('Сервер статистики недоступен, сохранённых данных пока нет')}
                </p>
              )}
              {fresh && data?.status === 'degraded' && (
                <p role="status" className="flex items-center gap-1.5 text-xs text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  {t("Часть сервисов отвечает с перебоями — данные могут быть неполными")}
                </p>
              )}
            </div>
            <div className={`grid grid-cols-2 gap-3 transition-opacity sm:gap-5 lg:grid-cols-5 ${isLoading ? 'opacity-60' : ''}`} aria-busy={isLoading}>
              {metrics.map(({ icon: Icon, label, value, sub, info }, i) => (
                <div key={label} className={`relative rounded-2xl bg-panel p-4 ${i === metrics.length - 1 ? 'col-span-2 lg:col-span-1' : ''}`}>
                  <InfoTip info={info} />
                  <div className="flex min-h-10 items-center gap-2 pr-6 text-[13px] text-ink sm:gap-2.5 sm:text-sm">
                    <Icon className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" strokeWidth={1.7} />
                    <span className="min-w-0 leading-tight">{t(label)}</span>
                  </div>
                  <p className="mt-4 text-[22px] font-semibold tracking-tight text-ink sm:text-[26px]">{fmt(value)}</p>
                  <p className="mt-0.5 text-xs leading-snug text-muted">{t(sub)}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Знания по дисциплинам */}
          <section className="mt-12">
            <h2 className="mb-3 text-lg font-medium tracking-tight text-ink sm:text-xl">{t("Знания по дисциплинам")}</h2>
            <div className="hidden overflow-hidden rounded-2xl bg-panel sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-panel-2 text-left text-xs text-ink-2">
                    <th className="px-4 py-4 font-normal">{t("Коллекция")}</th>
                    <th className="px-4 py-4 font-normal">{t("Проиндексировано фрагментов")}</th>
                    <th className="px-4 py-4 font-normal">{t("С LaTeX")}</th>
                    <th className="px-4 py-4 font-normal">{t("Источников")}</th>
                    <th className="w-[30%] px-4 py-4"><span className="sr-only">{t("Доля")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((collection) => {
                    const share = Math.round(((collection.points ?? 0) / totalPoints) * 100);
                    return (
                      <tr key={collection.key} className="border-t border-line first:border-t-0">
                        <td className="px-4 py-4 font-medium text-ink">{t(COLLECTION_NAME[collection.key] ?? collection.key)}</td>
                        <td className="px-4 py-4 tabular-nums text-ink">{fmt(collection.points)}</td>
                        <td className="px-4 py-4 tabular-nums text-ink">{fmt(collection.latex)}</td>
                        <td className="px-4 py-4 tabular-nums text-ink">{fmt(collection.sources)}</td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-4">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                              <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                            </div>
                            <span className="w-9 text-right tabular-nums text-ink">{share}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-line overflow-hidden rounded-2xl bg-panel sm:hidden">
              {rows.map((collection) => {
                const share = Math.round(((collection.points ?? 0) / totalPoints) * 100);
                return (
                  <div key={collection.key} className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-ink">{t(COLLECTION_NAME[collection.key] ?? collection.key)}</span>
                      <span className="text-sm tabular-nums text-ink">{share}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} /></div>
                    <dl className="grid grid-cols-3 gap-2 text-xs">
                      <div><dt className="text-muted">{t("Фрагментов")}</dt><dd className="tabular-nums text-ink">{fmt(collection.points)}</dd></div>
                      <div><dt className="text-muted">{t("С LaTeX")}</dt><dd className="tabular-nums text-ink">{fmt(collection.latex)}</dd></div>
                      <div><dt className="text-muted">{t("Источников")}</dt><dd className="tabular-nums text-ink">{fmt(collection.sources)}</dd></div>
                    </dl>
                  </div>
                );
              })}
            </div>
            {view && sourcesSum > view.sources_total && (
              <p className="mt-3 text-xs leading-snug text-muted">
                {t('Один источник может входить в несколько коллекций: его фрагменты раскладываются по разделам. Поэтому сумма по столбцу «Источников» ({sum}) больше числа источников в ядре ({total}).', { sum: fmt(sourcesSum), total: fmt(view.sources_total) })}
              </p>
            )}
          </section>

          <CoreGrowth stats={view} unavailable={offline && !view} />

          {/* Граф концептов */}
          <section className="mt-12">
            <div className="mb-3 flex flex-wrap items-center gap-3 sm:gap-4">
              <h2 className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t("Выберите концепт, чтобы изучить его роль")}</h2>
              <button type="button" disabled title={t("Backend API графа знаний пока нет")} className="flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-sm text-muted ring-1 ring-line">
                <Brain className="h-4 w-4" strokeWidth={1.7} />
                {t("Изделие не выбрано")}
                <ChevronDown className="ml-4 h-4 w-4" strokeWidth={1.7} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_365px]">
              <div className="relative min-h-[300px] overflow-hidden rounded-2xl bg-panel sm:min-h-[380px]">
                <GraphSkeleton />
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  <div className="max-w-sm rounded-2xl bg-card/90 p-4 text-center shadow-sm ring-1 ring-line backdrop-blur-sm">
                    <p className="font-medium text-ink">{t("Граф знаний недоступен")}</p>
                    <NoBackend className="mt-1 justify-center text-left" text={t("Backend API графа концептов пока нет. Связи между законами, материалами и расчётами появятся здесь.")} />
                  </div>
                </div>
                <div className="absolute bottom-4 left-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-line-strong" />{t("Инженерные знания")}</span>
                  <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-accent" />{t("Выбранные связи")}</span>
                </div>
              </div>

              <div className="flex flex-col gap-5">
                <div className="flex-1 rounded-2xl bg-panel p-4">
                  <p className="text-2xl font-semibold tracking-tight text-subtle">{t("Концепт")}</p>
                  <p className="mt-1 text-sm text-muted">{t("Роль в расчёте")}</p>
                  <NoBackend className="mt-4" text={t("Нет данных: backend API графа концептов пока нет.")} />
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-sm text-muted">{t("Используется для")}</p>
                    <p className="mt-1 text-sm text-subtle">—</p>
                  </div>
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-sm text-muted">{t("Связанные концепты")}</p>
                    <div className="mt-2 flex gap-2">
                      {[0, 1, 2].map((item) => <span key={item} className="h-8 w-20 rounded-lg bg-panel-3/80" />)}
                    </div>
                  </div>
                </div>
                <Link to="/account/knowledge" className="flex items-center justify-center gap-2 rounded-full bg-accent px-4 py-3 text-[15px] font-medium text-white transition-colors hover:bg-accent-hover">
                  <Plus className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  {t("Создать своё ядро")}
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
}
