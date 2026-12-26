import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, BookMarked, CalendarPlus, FolderTree, Plus, ServerOff, Sigma, Waypoints } from 'lucide-react';
import { Link } from 'react-router-dom';
import { skipToken } from '@reduxjs/toolkit/query/react';
import Layout from '../../components/Layout';
import { HERO_BELOW_HEADER, PAGE_HERO_TOP } from '../../components/pageLayout';
import KnowledgeChat from './KnowledgeChat';
import { getLocale, t } from '../../i18n/i18n';
import { useGetKnowledgeStatsQuery, type KnowledgeSeriesPoint, type KnowledgeStats } from '../../api/repository/KnowledgeApi';
import GrowthChart, { type GrowthMarker } from './components/GrowthChart';
import ConceptGraph from './components/ConceptGraph';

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

declare global {
  interface Window {
    /** Ставит scripts/prerender.mjs: страница снимается в статический HTML при сборке */
    __PRERENDER__?: boolean;
  }
}

/* T170: при пререндере живые числа и «Последние источники» в HTML не зашиваем — они устаревают
   с первой же загрузки. Поисковик получает нейтральный текст, браузер — свежие данные с сервера. */
const isPrerender = () => typeof window !== 'undefined' && !!window.__PRERENDER__;
// Сервер кэширует ответ на 5 минут: опрашиваем так же часто, но только видимую вкладку,
// и сразу при возврате на вкладку или в сеть — открытая вкладка не застревает на старых данных.
const STATS_REFRESH_S = 300;
const PRERENDER_NOTE = 'Ядро пополняется каждый день. Актуальные показатели и последние добавленные источники загружаются при открытии страницы.';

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
  // Подсказка «что означает показатель» (T74): мышью — по наведению, пальцем и с клавиатуры — по нажатию.
  // Раньше касание давало mouseenter (открыть) и сразу click (закрыть), и на телефоне она не открывалась.
  // Позиция — fixed с поправкой на края окна: у левых карточек на 390 px подсказка уходила за экран.
  const [pos, setPos] = useState<{ top: number; left: number; anchorTop: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const WIDTH = 288;

  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(8, r.right - WIDTH), window.innerWidth - WIDTH - 8);
    setPos({ top: r.bottom + 8, left: Math.max(8, left), anchorTop: r.top });
  };
  const hide = () => setPos(null);

  // Не хватает места снизу — подсказка открывается над кнопкой
  useLayoutEffect(() => {
    const h = tipRef.current?.offsetHeight ?? 0;
    if (!pos || !h || pos.top + h <= window.innerHeight - 8) return;
    const above = pos.anchorTop - 8 - h;
    if (above >= 8 && above !== pos.top) setPos({ ...pos, top: above });
  }, [pos]);

  useEffect(() => {
    if (!pos) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) hide();
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [pos]);

  return (
    <div
      ref={ref}
      className="absolute right-3 top-3"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') show(); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') hide(); }}
    >
      <button
        type="button"
        aria-label={t("Что означает показатель")}
        aria-expanded={!!pos}
        aria-describedby={pos ? tipId : undefined}
        onClick={() => (pos ? hide() : show())}
        className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-surface transition-colors before:absolute before:-inset-2.5 before:content-[''] hover:bg-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        ?
      </button>
      {pos && (
        <div ref={tipRef} id={tipId} role="tooltip" style={{ top: pos.top, left: pos.left, width: WIDTH }} className="fixed z-30 max-w-[calc(100vw-16px)] rounded-2xl bg-card p-4 text-[13px] leading-snug shadow-[0_12px_40px_rgb(0_0_0/0.14)] ring-1 ring-line">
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

function CoreGrowth({ stats, unavailable, prerender = false }: { stats: KnowledgeStats | undefined; unavailable: boolean; prerender?: boolean }) {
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
      {prerender ? (
        <div className="rounded-2xl bg-panel p-5">
          <p className="text-sm text-ink-2">{t(PRERENDER_NOTE)}</p>
        </div>
      ) : unavailable || !stats ? (
        <div className="rounded-2xl bg-panel p-5" aria-busy={!unavailable}>
          <NoBackend text={unavailable ? t('Сервер статистики сейчас недоступен. График роста и последние источники появятся, когда он ответит.') : t('Загружаем статистику…')} />
          {!unavailable && (
            <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_365px]" aria-hidden="true">
              <div className="h-40 animate-pulse rounded-xl bg-panel-2" />
              <div className="space-y-3">
                <p className="text-sm font-medium text-ink">{t('Последние источники')}</p>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-3.5 w-11/12 animate-pulse rounded bg-panel-2" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-panel-2" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_365px]">
          {/* content-start items-start: карточки графиков по своей высоте, а не по высоте списка источников справа и не по
              соседней карточке с пояснением (замечание дизайнера 22.12 — «не показывать пустоту») */}
          <div className="grid min-w-0 grid-cols-1 content-start items-start gap-5 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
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
  const [prerender] = useState(isPrerender);
  const { data, isError, isLoading } = useGetKnowledgeStatsQuery(prerender ? skipToken : undefined, {
    refetchOnMountOrArgChange: STATS_REFRESH_S,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    pollingInterval: STATS_REFRESH_S * 1000,
    skipPollingIfUnfocused: true,
  });
  const fresh = !prerender && !!data && !isError && data.status !== 'unavailable';
  // Последний удачный ответ: при сбое повтора по фокусу или опросу показываем его,
  // а не снимок localStorage на момент открытия страницы.
  // Обновляем прямо при рендере (так React советует подстраивать состояние под новые props).
  const [cached, setCached] = useState(() => (prerender ? null : readCache()));
  if (fresh && data && cached !== data) setCached(data);
  useEffect(() => {
    if (fresh && data) writeCache(data);
  }, [fresh, data]);
  // Сервер не ответил или ответил «unavailable» — последние известные значения из кэша браузера
  const offline = !prerender && !isLoading && !fresh;
  // Пока идёт загрузка — заглушка, а не старые данные из кэша: кэш только для недоступного сервера
  const view: KnowledgeStats | undefined = fresh ? data : offline ? cached ?? undefined : undefined;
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
        <Link to="/account/knowledge" aria-label={t("Создать своё ядро")} title={t("Создать своё ядро")} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent-strong px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          <span className="hidden sm:inline">{t("Создать своё ядро")}</span>
        </Link>
      }
    >
      <main className="thin-scroll relative min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-[1136px]">
          {/* Заголовок и вопрос ИИ-инженеру */}
          <section className={`pb-12 ${PAGE_HERO_TOP} ${HERO_BELOW_HEADER} text-center`}>
            <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[40px]">{t("Инженерное ядро из физических законов, реальных материалов и математических формул")}</h1>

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

          <CoreGrowth stats={view} unavailable={offline && !view} prerender={prerender} />

          {/* Граф кластеров ядра: GET /knowledge/graph, срез обновляется ночью */}
          <ConceptGraph />
        </div>
      </main>
    </Layout>
  );
}
