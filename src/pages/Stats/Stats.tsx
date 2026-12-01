import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, BookMarked, Brain, CalendarPlus, ChevronDown, FolderTree, Plus, ServerOff, Sigma, Waypoints } from 'lucide-react';
import { Link } from 'react-router-dom';
import Layout from '../../components/Layout';
import KnowledgeChat from './KnowledgeChat';
import { getLocale, t } from '../../i18n/i18n';
import { useGetKnowledgeStatsQuery, type KnowledgeStats } from '../../api/repository/KnowledgeApi';
import GrowthChart from './components/GrowthChart';

/* Запасной вариант: снимок векторной базы на 26.11.2026 — показываем, если API статистики недоступен */
const COLLECTION_NAME: Record<string, string> = {
  general: 'Общая инженерия',
  structural: 'Прочность и конструкции',
  thermodynamics: 'Термодинамика',
  hydraulics: 'Гидравлика',
  geometry: 'Геометрия',
};
const COLLECTION_ORDER = ['general', 'structural', 'thermodynamics', 'hydraulics', 'geometry'];

type CollectionRow = { key: string; points: number; latex: number; sources: number };

const FALLBACK_COLLECTIONS: CollectionRow[] = [
  { key: 'general', points: 269227, latex: 108274, sources: 170 },
  { key: 'structural', points: 170957, latex: 57283, sources: 212 },
  { key: 'thermodynamics', points: 146733, latex: 64111, sources: 229 },
  { key: 'hydraulics', points: 86244, latex: 48428, sources: 222 },
  { key: 'geometry', points: 12152, latex: 6318, sources: 208 },
];
const FALLBACK = {
  sources_total: 279,
  points_total: FALLBACK_COLLECTIONS.reduce((sum, c) => sum + c.points, 0),
  latex_chunks: FALLBACK_COLLECTIONS.reduce((sum, c) => sum + c.latex, 0),
  sources_added_30d: null as number | null,
};

type Metric = {
  icon: LucideIcon;
  label: string;
  value: number | null;
  sub: string;
  info: { what: string; how: string; read: string };
};

function buildMetrics(v: { sources_total: number; points_total: number; collections: number; latex_chunks: number; sources_added_30d: number | null }): Metric[] {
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
      icon: Waypoints, label: 'Чанков в индексе', value: v.points_total, sub: 'фрагментов для поиска',
      info: {
        what: 'Фрагменты текста, на которые разбиты документы для поиска.',
        how: 'Сумма чанков (points) во всех коллекциях векторной базы.',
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
      icon: Sigma, label: 'Чанков с LaTeX', value: v.latex_chunks, sub: 'фрагментов с формулами',
      info: {
        what: 'Фрагменты, в которых есть математические формулы в LaTeX.',
        how: 'Количество чанков с LaTeX-разметкой по всем коллекциям.',
        read: 'Показывает, сколько расчётного материала доступно ИИ-инженеру.',
      },
    },
    {
      icon: CalendarPlus, label: 'Добавлено за 30 дней', value: v.sources_added_30d, sub: 'новых источников',
      info: {
        what: 'Сколько источников вошло в ядро за последние 30 дней.',
        how: 'Источники, активированные за 30 дней и до сих пор участвующие в поиске.',
        read: 'Показывает, как быстро растёт ядро знаний.',
      },
    },
  ];
}

const fmt = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString(getLocale()));
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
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

function CoreGrowth({ stats, unavailable }: { stats: KnowledgeStats | undefined; unavailable: boolean }) {
  const series = stats?.quality?.series ?? [];
  const recent = stats?.recent_public_sources ?? [];
  const k = stats?.quality?.top_k ?? 5;
  return (
    <section className="mt-12" aria-labelledby="core-growth">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="core-growth" className="text-lg font-medium tracking-tight text-ink sm:text-xl">{t('Развитие ядра')}</h2>
        {stats?.updated_at && <p className="text-xs text-muted">{t('Обновлено {date}', { date: fmtDateTime(stats.updated_at) })}</p>}
      </div>
      {unavailable || !stats ? (
        <div className="rounded-2xl bg-panel p-5">
          <NoBackend text={unavailable ? t('Сервер статистики сейчас недоступен. График роста и последние источники появятся, когда он ответит.') : t('Загружаем статистику…')} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_365px]">
          <div className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div className="min-w-0 rounded-2xl bg-panel p-4">
              <p className="text-sm font-medium text-ink">{t('Чанков в индексе')}</p>
              <p className="mt-0.5 text-xs text-muted">{t('за 90 дней')}</p>
              <div className="mt-3">
                {series.some((p) => p.points_total != null) ? (
                  <GrowthChart label={t('Чанков в индексе за 90 дней')} data={series.map((p) => ({ day: p.day, value: p.points_total }))} format={fmtCompact} />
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
              <p className="mt-0.5 text-xs text-muted">
                {t('доля контрольных вопросов, на которые нужный фрагмент нашёлся в первых {k} результатах', { k })}
              </p>
              <div className="mt-3">
                {series.some((p) => p.hit_at_k != null) ? (
                  <GrowthChart label={t('Качество поиска за 90 дней')} data={series.map((p) => ({ day: p.day, value: p.hit_at_k }))} format={fmtQ} color="var(--color-success)" />
                ) : (
                  <p className="py-10 text-center text-sm text-muted">{t('Оценок качества ещё не было')}</p>
                )}
              </div>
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
  const live = !!data && !isError;
  const rows: CollectionRow[] = live
    ? [...data.collections]
        .sort((a, b) => COLLECTION_ORDER.indexOf(a.key) - COLLECTION_ORDER.indexOf(b.key))
        .map((c) => ({ key: c.key, points: c.points, latex: c.latex, sources: c.sources }))
    : FALLBACK_COLLECTIONS;
  const totalPoints = rows.reduce((sum, c) => sum + c.points, 0) || 1;
  const metrics = buildMetrics(
    live
      ? { sources_total: data.sources_total, points_total: data.points_total, collections: data.collections.length, latex_chunks: data.latex_chunks, sources_added_30d: data.sources_added_30d }
      : { ...FALLBACK, collections: FALLBACK_COLLECTIONS.length },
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
              {isError && <p role="status" className="text-xs text-muted">{t("Сервер статистики недоступен — данные на 26.11.2026")}</p>}
              {live && data.status === 'degraded' && (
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
                    <th className="px-4 py-4 font-normal">{t("Проиндексировано чанков")}</th>
                    <th className="px-4 py-4 font-normal">{t("С LaTeX")}</th>
                    <th className="px-4 py-4 font-normal">{t("Источников")}</th>
                    <th className="w-[30%] px-4 py-4"><span className="sr-only">{t("Доля")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((collection) => {
                    const share = Math.round((collection.points / totalPoints) * 100);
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
                const share = Math.round((collection.points / totalPoints) * 100);
                return (
                  <div key={collection.key} className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-ink">{t(COLLECTION_NAME[collection.key] ?? collection.key)}</span>
                      <span className="text-sm tabular-nums text-ink">{share}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} /></div>
                    <dl className="grid grid-cols-3 gap-2 text-xs">
                      <div><dt className="text-muted">{t("Чанков")}</dt><dd className="tabular-nums text-ink">{fmt(collection.points)}</dd></div>
                      <div><dt className="text-muted">{t("С LaTeX")}</dt><dd className="tabular-nums text-ink">{fmt(collection.latex)}</dd></div>
                      <div><dt className="text-muted">{t("Источников")}</dt><dd className="tabular-nums text-ink">{fmt(collection.sources)}</dd></div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </section>

          <CoreGrowth stats={live ? data : undefined} unavailable={isError} />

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
