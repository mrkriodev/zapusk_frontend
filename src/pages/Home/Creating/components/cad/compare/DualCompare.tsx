import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, Box, Check, Info, Loader2, Rotate3d } from "lucide-react";
import type { CadCompare, CadState, CadVariant } from "../../../../../../types/apiTypes/CadTypes";
import { getLocale, t } from "../../../../../../i18n/i18n";
import { useTheme } from "../../../../../../theme/theme";
import LazyStlViewer from "../../../../../../viewer/LazyStlViewer";
import { useDispatch } from "react-redux";
import { baseApi } from "../../../../../../api/baseApi";
import { serverNow } from "../../../../../../api/serverClock";
import { variantsPending } from "./variantsWatch";
import { fetchVariantStl, useGetCadVariantsQuery, useSelectCadVariantMutation, variantThumbnail, type MeshFormat } from "./compareApi";

/** Пока PicoGK (или CadQuery) строится, перечитываем варианты раз в 5 с */
const POLL_MS = 5000;
/** T208: у свежей карточки сравнения ещё нет (404) — раз в 10 с, пока не выйдет срок ожидания */
const POLL_SLOW_MS = 10_000;
/** T218: 404 compare_not_found у свежей карточки — 3 запроса (≈ 20 с) в обычном темпе… */
const NOT_FOUND_MAX = 3;
/** …T224: дальше редкая проверка раз в 60 с, пока карточке нет 10 мин (срок ожидания T208 + 4 мин): поздний PicoGK появится без перезагрузки */
const POLL_RARE_MS = 60_000;
const RARE_EXTRA_MS = 4 * 60_000;

const ENGINE_LABELS: Record<string, string> = { cadquery: "CadQuery", picogk: "PicoGK" };
const engineLabel = (engine: string) => ENGINE_LABELS[engine] ?? engine;
const engineOrder = (engine: string) => (engine === "cadquery" ? 0 : engine === "picogk" ? 1 : 2);

/** Причина неудачи на понятном языке по коду сервера */
const REASONS: Record<string, string> = {
  timeout: "Построение не уложилось в отведённое время.",
  kernel_unavailable: "Ядро построения сейчас недоступно на сервере.",
  invalid_geometry: "С этими параметрами не получилось построить корректную геометрию.",
  not_watertight: "Сетка получилась незамкнутой — такую модель нельзя напечатать.",
  unsupported_feature: "Ядро пока не поддерживает одну из операций этой модели.",
  out_of_memory: "Для построения не хватило памяти сервера.",
  disk_low: "На сервере не хватило места, вариант не строился.",
  expired: "Вариант не был выбран, и его файлы удалены по сроку хранения.",
};
const SELECT_ERRORS: Record<string, string> = {
  variant_not_ready: "Этот вариант ещё строится.",
  variant_expired: "Файлы варианта удалены по сроку хранения.",
};
const failureReason = (variant: CadVariant) => t(REASONS[variant.status === "expired" ? "expired" : variant.error_code ?? ""] ?? "Модель не построилась по внутренней ошибке сервера.");
/** T215: без облегчённой сетки полный STL варианта грузим в превью и окно 3D, только если он не больше 30 МБ */
const PREVIEW_STL_MAX_BYTES = 30 * 1024 * 1024;
/** Что грузить в превью и окно 3D: облегчённую сетку; без неё (T215, preview_mesh = null) — полный STL до 30 МБ.
 * У CadQuery без размера STL — как раньше; у PicoGK без размера полный STL не качаем (он до ~0,5 ГБ). */
const meshFormat = (v: CadVariant, compare: CadCompare, version: number): { format: MeshFormat; meshVersion?: number } | null => {
  if (v.files?.preview_mesh) return { format: "preview_mesh" };
  // выбранный PicoGK без ссылки у варианта — облегчённая сетка новой версии
  if (v.id === compare.selected_variant_id && compare.selected_version != null && compare.selected_version !== version) return { format: "version_mesh", meshVersion: compare.selected_version };
  const hasStl = v.engine === "cadquery" ? v.files?.stl !== null : Boolean(v.files?.stl);
  if (!hasStl) return null;
  if (v.stl_size_bytes == null) return v.engine === "cadquery" ? { format: "stl" } : null;
  return v.stl_size_bytes <= PREVIEW_STL_MAX_BYTES ? { format: "stl" } : null;
};
/** Подсказка к заглушке «Превью недоступно»: причина сервера (preview_note), иначе — своими словами */
const noPreviewHint = (v: CadVariant) => v.preview_note?.trim()
  || (v.files?.stl && v.stl_size_bytes != null && v.stl_size_bytes > PREVIEW_STL_MAX_BYTES
    ? t("Полная сетка слишком большая для просмотра в браузере ({size}).", { size: formatBytes(v.stl_size_bytes) })
    : t("Сетки для просмотра нет."));

type VariantNote = { text: string; severity: "error" | "warning" };

/** T222: предупреждения варианта — text из warning_items (T214, уже на языке запроса; info не показываем),
 * без них — строки warnings (#202). Поля нет — пусто. Свой словарь не нужен: переводит сервер.
 * severity «error» (бэкенд #213) — ошибкой, красным и первой; при повторе текста остаётся более строгая */
const variantWarnings = (v: CadVariant): VariantNote[] => {
  const raw: { text: unknown; severity?: string }[] = Array.isArray(v.warning_items)
    ? v.warning_items.filter((m) => m && m.severity !== "info")
    : Array.isArray(v.warnings) ? v.warnings.map((text) => ({ text })) : [];
  const out = new Map<string, VariantNote>();
  for (const m of raw) {
    const text = typeof m.text === "string" ? m.text.trim() : "";
    if (!text) continue;
    const severity = m.severity === "error" ? "error" : "warning";
    if (out.get(text)?.severity !== "error") out.set(text, { text, severity });
  }
  return [...out.values()].sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
};

function VariantWarnings({ engine, items }: { engine: string; items: VariantNote[] }) {
  if (!items.length) return null;
  return <ul data-variant-warnings={engine} aria-label={t("Предупреждения варианта {engine}", { engine: engineLabel(engine) })} className="mt-3 space-y-1.5">
    {items.map(({ text, severity }) => {
      const error = severity === "error";
      const Icon = error ? AlertCircle : AlertTriangle;
      return <li key={text} role="note" data-severity={severity} className={`flex gap-2 rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed ${error ? "border-danger/30 bg-danger-soft text-danger" : "border-warning/30 bg-warning-soft text-warning"}`}>
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
        <span className="min-w-0 break-words">{text}</span>
      </li>;
    })}
  </ul>;
}

function NoPreview({ hint }: { hint: string }) {
  return <div role="img" aria-label={`${t("Превью недоступно")}. ${hint}`} title={hint} data-no-preview className="flex h-[120px] w-full flex-col items-center justify-center gap-1.5 rounded-xl bg-panel-2 px-3 text-center text-xs text-muted ring-1 ring-line/60 sm:h-[140px]">
    <Box className="h-10 w-10 text-subtle" strokeWidth={1.2} />
    <span className="flex items-center gap-1 font-medium text-ink-2">{t("Превью недоступно")}<Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden /></span>
    <span className="line-clamp-2 max-w-full break-words">{hint}</span>
  </div>;
}

const num = (value: number, digits = 1) => value.toLocaleString(getLocale(), { maximumFractionDigits: digits });
function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const s = ms / 1000;
  if (s < 60) return t("{n} с", { n: num(s, s < 10 ? 1 : 0) });
  return t("{m} мин {s} с", { m: Math.floor(s / 60), s: String(Math.round(s % 60)).padStart(2, "0") });
}
function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024 * 1024) return t("{n} кБ", { n: num(bytes / 1024, 0) });
  return t("{n} МБ", { n: num(bytes / 1024 / 1024, 1) });
}
const cm3 = (v: number | null | undefined) => (v == null ? "—" : t("{n} см³", { n: num(v / 1000, 1) }));
const cm2 = (v: number | null | undefined) => (v == null ? "—" : t("{n} см²", { n: num(v / 100, 1) }));
const bbox = (b: CadVariant["bbox_mm"]) => (b && b.x != null && b.y != null && b.z != null ? t("{x} × {y} × {z} мм", { x: num(b.x), y: num(b.y), z: num(b.z) }) : "—");
const pct = (a: number | null | undefined, b: number | null | undefined) => {
  if (a == null || b == null || !a) return "—";
  const d = ((b - a) / a) * 100;
  if (Math.abs(d) < 0.05) return t("совпадает");
  return d >= 100 ? `×${num(b / a, 1)}` : `${d > 0 ? "+" : "−"}${num(Math.abs(d), 1)} %`;
};
const bboxDelta = (a: CadVariant["bbox_mm"], b: CadVariant["bbox_mm"], server?: CadVariant["bbox_mm"]) => {
  const axes = (["x", "y", "z"] as const).map((k) => (server?.[k] != null ? Math.abs(server[k] as number) : a?.[k] != null && b?.[k] != null ? Math.abs((b[k] as number) - (a[k] as number)) : null));
  if (axes.some((d) => d == null)) return "—";
  const max = Math.max(...(axes as number[]));
  return max < 0.05 ? t("совпадает") : t("до {n} мм", { n: num(max, 1) });
};

function Thumbnail({ args, title, onOpen }: { args: { conversationId: string; version: number; variantId: string; format: MeshFormat; meshVersion?: number }; title: string; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const key = `${args.variantId}:${args.format}:${args.meshVersion ?? ""}:${theme}`;
  const [state, setState] = useState<{ key: string; url?: string; failed?: boolean } | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: "200px" });
    io.observe(node);
    return () => io.disconnect();
  }, [visible]);
  const { conversationId, version, variantId, format, meshVersion } = args;
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    variantThumbnail({ conversationId, version, variantId, format, meshVersion }).then((url) => alive && setState({ key, url })).catch(() => alive && setState({ key, failed: true }));
    return () => { alive = false; };
  }, [visible, conversationId, version, variantId, format, meshVersion, key]);
  const current = state?.key === key ? state : null;
  // data-thumb — состояние превью для e2e: idle (не в зоне видимости) → loading → ready | failed
  const thumb = current?.url ? "ready" : current?.failed ? "failed" : visible ? "loading" : "idle";
  return <button ref={ref} type="button" onClick={onOpen} data-thumb={thumb} aria-label={t("Просмотр 3D модели «{title}»", { title })} className="group relative flex h-[120px] w-full items-center justify-center overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ring-1 ring-line/60 sm:h-[140px]">
    {current?.url ? <img src={current.url} alt={title} draggable={false} className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105" /> : <Box className={`h-14 w-14 text-subtle ${current ? "" : "animate-pulse"}`} strokeWidth={1.2} />}
    <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-xs font-medium text-ink shadow-sm ring-1 ring-line/70 transition-colors group-hover:bg-accent-strong group-hover:text-white group-hover:ring-accent"><Rotate3d className="h-3.5 w-3.5" strokeWidth={1.8} />{t("Просмотр 3D")}</span>
  </button>;
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return <div className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className={`mt-0.5 font-medium ${tone === "warn" ? "text-warning" : tone === "ok" ? "text-accent-text" : ""}`}>{value}</dd></div>;
}

/**
 * T175: две модели одной версии (CadQuery и PicoGK) рядом — превью, «Просмотр 3D», время, размер STL, замкнутость сетки
 * и отличия по геометрии; «Выбрать этот вариант» делает вариант версией модели. Ленивый чанк карточки CAD.
 */
export default function DualCompare({ cad, conversationId, title, watchUntil = null, onLive }: {
  cad: CadState; conversationId: string; title: string;
  /** T208: свежая карточка — ждём варианты до этого момента (часы сервера, мс), даже если в cad.compare их ещё нет */
  watchUntil?: number | null;
  /** T208: сравнение пришло опросом — карточка прячет одиночное превью */
  onLive?: (live: boolean) => void;
}) {
  const version = cad.version;
  const initial = cad.compare?.enabled === true ? cad.compare : null;
  // Опрос …/variants — пока по данным cad.compare что-то строится или (T208) у свежей карточки сравнения ещё нет;
  // после «Выбрать» /cad перечитывается сам. 404 compare_not_found — остаёмся на данных cad.compare.
  const initialBuilding = variantsPending(initial);
  const [watchOver, setWatchOver] = useState(() => watchUntil == null || serverNow() >= watchUntil);
  useEffect(() => {
    if (watchUntil == null || watchOver) return;
    const id = window.setTimeout(() => setWatchOver(true), Math.max(watchUntil - serverNow(), 0));
    return () => window.clearTimeout(id);
  }, [watchUntil, watchOver]);
  const watching = watchUntil != null && !watchOver;
  // T224: после NOT_FOUND_MAX ответов 404 окно ожидания продлевается до rareUntil с редкой проверкой
  const rareUntil = watchUntil == null ? null : watchUntil + RARE_EXTRA_MS;
  const [rareOver, setRareOver] = useState(() => rareUntil == null || serverNow() >= rareUntil);
  useEffect(() => {
    if (rareUntil == null || rareOver) return;
    const id = window.setTimeout(() => setRareOver(true), Math.max(rareUntil - serverNow(), 0));
    return () => window.clearTimeout(id);
  }, [rareUntil, rareOver]);
  const [extended, setExtended] = useState(false);
  const windowOver = extended ? rareOver : watchOver;
  const listening = watchUntil != null && !windowOver;
  const [pollMs, setPollMs] = useState(POLL_MS);
  const skip = !initialBuilding && !listening;
  // T234: опрос — свой таймер от последнего ответа, а не pollingInterval RTK. RTK при увеличении интервала (10 → 60 с)
  // не снимает уже поставленный таймер, и после третьего 404 уходил лишний запрос через 10 с. Здесь смена темпа
  // переставляет таймер сразу; запрос в пути не трогаем — следующий ставится по его ответу.
  const { data, error: loadError, requestId, isFetching, refetch } = useGetCadVariantsQuery({ conversationId, version }, { skip });
  const notFound = Boolean(loadError && (loadError as { status?: number }).status === 404);
  // T218: сколько ответов 404 подряд (по requestId запроса); после NOT_FOUND_MAX — редкая проверка (T224).
  // T234: считаем только пришедшие ответы — пока следующий запрос в пути, error ещё от прошлого 404 при новом requestId,
  // и без !isFetching промах засчитывался до ответа: после двух настоящих 404 опрос уходил дальше, чем нужно.
  const [misses, setMisses] = useState<{ last: string | undefined; count: number }>({ last: undefined, count: 0 });
  if (!isFetching && requestId !== misses.last && (notFound || data)) setMisses({ last: requestId, count: notFound ? misses.count + 1 : 0 });
  if (!extended && notFound && misses.count >= NOT_FOUND_MAX && watchUntil != null) setExtended(true);
  const fresh = (initialBuilding || watchUntil != null) && !notFound && data?.enabled !== false ? data ?? null : null;
  const compare = fresh ?? initial;
  const building = compare ? variantsPending(compare) : listening;
  // Темп опроса по данным (меняем в рендере, без эффекта): достроилось или вышел срок ожидания — 0;
  // 404 у свежей карточки — вариант ещё не записан: раз в 10 с, после NOT_FOUND_MAX ответов — раз в 60 с до 10 мин (T224)
  const nextPoll = !building || (watchUntil != null && windowOver && !initialBuilding) ? 0
    : notFound ? (extended ? (rareOver ? 0 : POLL_RARE_MS) : watching ? POLL_SLOW_MS : 0)
    : POLL_MS;
  if (pollMs && nextPoll !== pollMs) setPollMs(nextPoll);
  useEffect(() => {
    if (skip || isFetching || !pollMs) return;
    const id = window.setTimeout(() => void refetch(), pollMs);
    return () => window.clearTimeout(id);
  }, [skip, isFetching, pollMs, requestId, refetch]);
  const live = Boolean(fresh && !initial);
  useEffect(() => { onLive?.(live); }, [live, onLive]);
  const [select, { isLoading: selecting }] = useSelectCadVariantMutation();
  const dispatch = useDispatch();
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<number | null>(null);
  const [viewing, setViewing] = useState<CadVariant | null>(null);
  const items = useMemo(() => [...(compare?.items ?? [])].sort((a, b) => engineOrder(a.engine) - engineOrder(b.engine)), [compare?.items]);
  const isBuilding = (v: CadVariant) => v.status === "building" || v.status === "pending";
  const shown = items.filter((v) => v.status === "ready" || isBuilding(v));
  const pendingEngines = items.filter(isBuilding).map((v) => engineLabel(v.engine));
  const readyEngines = items.filter((v) => v.status === "ready").map((v) => engineLabel(v.engine));
  const failed = items.filter((v) => v.status === "failed" || v.status === "expired");
  const selectedId = compare?.selected_variant_id ?? null;
  // После перезагрузки номер новой версии — из compare.selected_version (сервер T175)
  const newVersion = created ?? (compare?.selected_version != null && compare.selected_version !== version ? compare.selected_version : null);
  const canChoose = !selectedId && shown.length > 1;
  const [a, b] = shown;
  const bothReady = shown.length === 2 && a.status === "ready" && b.status === "ready";
  const choose = async (variant: CadVariant) => {
    setError(null);
    try {
      const result = await select({ conversationId, version, variantId: variant.id }).unwrap();
      if (result.version != null && result.version !== version) setCreated(result.version);
    } catch (e) {
      const body = (e as { data?: { detail?: unknown; code?: unknown } })?.data;
      const detail = body?.detail;
      const code = String(typeof detail === "string" ? detail : (detail as { code?: unknown } | undefined)?.code ?? body?.code ?? "");
      // данные устарели (вариант истёк или ещё строится) — перечитываем /cad и …/variants
      dispatch(baseApi.util.invalidateTags([{ type: "Cad", id: conversationId }, { type: "Cad", id: `${conversationId}:${version}:variants` }]));
      if (code !== "already_selected") setError(t(SELECT_ERRORS[code] ?? "Не удалось выбрать вариант. Попробуйте ещё раз."));
    }
  };
  // Сравнения пока нет (ждём первый ответ или 404) — карточка остаётся прежней
  if (!compare) return null;
  const stale = watchUntil != null && windowOver && !initialBuilding && pendingEngines.length > 0;
  return <section data-cad-compare className="mt-3" aria-label={t("Сравнение моделей CadQuery и PicoGK")}>
    {(shown.length > 1 || selectedId) && <p className="text-xs text-muted">{newVersion != null ? t("Вариант выбран: создана версия v{version}.", { version: newVersion }) : selectedId ? t("Вариант выбран и стал версией модели.") : shown.length > 1 && pendingEngines.length > 0 && readyEngines.length > 0 ? t("Модель строится двумя ядрами: {ready} готов, {pending} — в процессе.", { ready: readyEngines.join(", "), pending: pendingEngines.join(", ") })
      : shown.length > 1 ? t("Модель построена двумя ядрами. Сравните варианты и выберите один — он станет версией модели.")  : ""}</p>}
    {pendingEngines.length > 0 && !selectedId && <p role="status" data-variant-pending className="mt-2 flex items-center gap-2 rounded-lg bg-panel-2 px-2.5 py-1.5 text-xs text-ink-2 ring-1 ring-line/70">
      <Loader2 className={`h-3.5 w-3.5 shrink-0 ${stale ? "" : "animate-spin"}`} strokeWidth={1.8} />
      <span>{t("{engine} строится…", { engine: pendingEngines.join(", ") })}{stale ? ` ${t("Обновите страницу позже, чтобы сравнить варианты.")}` : ` ${t("Сравнение появится здесь, как только модель будет готова.")}`}</span>
    </p>}
    {failed.map((v) => <div key={v.id} role="note" data-variant-failed={v.engine} className="mt-2 flex gap-2 rounded-lg border border-warning/30 bg-warning-soft p-2 text-xs text-warning">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
      <div className="min-w-0"><p><strong>{v.status === "expired" && selectedId ? t("Вариант {engine} не выбран.", { engine: engineLabel(v.engine) }) : v.status === "expired" ? t("Вариант {engine} удалён.", { engine: engineLabel(v.engine) }) : t("Вариант {engine} не построен.", { engine: engineLabel(v.engine) })}</strong> {v.status === "expired" && selectedId ? t("Его файлы удалены.") : failureReason(v)}{shown[0] ? ` ${t("Показана модель {engine}.", { engine: engineLabel(shown[0].engine) })}` : ""}</p>
        {v.status === "failed" && v.error_message && <details className="mt-1"><summary className="cursor-pointer">{t("Подробности")}</summary><p className="mt-1 whitespace-pre-wrap break-words text-ink-2">{v.error_message}</p></details>}</div>
    </div>)}
    <div className={`mt-3 grid gap-3 ${shown.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {shown.map((v) => {
        const label = engineLabel(v.engine);
        const vTitle = `${title} · ${label}`;
        const isSelected = selectedId === v.id;
        return <article key={v.id} data-variant={v.engine} data-status={v.status} className={`min-w-0 rounded-xl p-3 ring-1 ${isSelected ? "bg-accent-soft/40 ring-accent/50" : selectedId ? "bg-card ring-line/70 opacity-80" : "bg-card ring-line/70"}`}>
          <header className="mb-2 flex items-center justify-between gap-2"><h4 className="text-[14px] font-semibold text-ink">{label}{v.voxel_mm != null && <span className="ml-1.5 text-xs font-normal text-muted">{t("воксель {n} мм", { n: num(v.voxel_mm, 2) })}</span>}</h4>
            {isSelected ? <span className="flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-text ring-1 ring-accent/30"><Check className="h-3.5 w-3.5" strokeWidth={2} />{t("Выбран")}</span>
              : isBuilding(v) ? <span className="flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-0.5 text-xs font-medium text-ink-2 ring-1 ring-line"><Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} />{t("Строится")}</span>
              : <span className="rounded-full bg-panel-2 px-2.5 py-0.5 text-xs font-medium text-ink-2 ring-1 ring-line">{t("Готово")}</span>}
          </header>
          {v.status === "ready" && meshFormat(v, compare, version) ? <Thumbnail args={{ conversationId, version, variantId: v.id, ...meshFormat(v, compare, version)! }} title={vTitle} onOpen={() => setViewing(v)} />
            : v.status === "ready" ? <NoPreview hint={noPreviewHint(v)} />
            : <div className="flex h-[120px] w-full flex-col items-center justify-center gap-2 rounded-xl bg-panel-2 text-xs text-muted ring-1 ring-line/60 sm:h-[140px]"><Loader2 className="h-6 w-6 animate-spin" strokeWidth={1.6} />{t("Модель {engine} строится…", { engine: label })}</div>}
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2">
            <Metric label={t("Время построения")} value={v.status === "ready" ? formatDuration(v.build_time_ms) : "—"} />
            <Metric label={t("Размер STL")} value={v.status === "ready" ? formatBytes(v.stl_size_bytes) : "—"} />
            <Metric label={t("Замкнутая сетка")} value={v.status !== "ready" || v.watertight == null ? "—" : v.watertight ? t("Да") : t("Нет")} tone={v.status === "ready" && v.watertight != null ? (v.watertight ? "ok" : "warn") : undefined} />
          </dl>
          <VariantWarnings engine={v.engine} items={variantWarnings(v)} />
          {canChoose && <button type="button" disabled={v.status !== "ready" || selecting} onClick={() => void choose(v)} className="mt-3 w-full rounded-full bg-accent-strong px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong/90 disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-muted">{t("Выбрать этот вариант")}</button>}
        </article>;
      })}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-warning">{error}</p>}
    {bothReady && <div data-compare-diff className="mt-3 overflow-x-auto">
      <h4 className="text-xs font-semibold">{t("Отличия по геометрии")}</h4>
      <table className="mt-1 w-full text-left text-xs"><thead><tr className="text-muted"><th className="p-1.5 font-normal" /><th className="p-1.5 font-medium">{engineLabel(a.engine)}</th><th className="p-1.5 font-medium">{engineLabel(b.engine)}</th><th className="p-1.5 font-medium">{t("Разница")}</th></tr></thead>
        <tbody>
          <tr className="border-t border-line"><th className="p-1.5 font-normal text-ink-2">{t("Объём")}</th><td className="p-1.5">{cm3(a.volume_mm3)}</td><td className="p-1.5">{cm3(b.volume_mm3)}</td><td className="p-1.5">{compare.diff?.volume_delta_pct != null ? `${compare.diff.volume_delta_pct > 0 ? "+" : compare.diff.volume_delta_pct < 0 ? "−" : ""}${num(Math.abs(compare.diff.volume_delta_pct), 1)} %` : pct(a.volume_mm3, b.volume_mm3)}</td></tr>
          <tr className="border-t border-line"><th className="p-1.5 font-normal text-ink-2">{t("Площадь поверхности")}</th><td className="p-1.5">{cm2(a.surface_area_mm2)}</td><td className="p-1.5">{cm2(b.surface_area_mm2)}</td><td className="p-1.5">{pct(a.surface_area_mm2, b.surface_area_mm2)}</td></tr>
          <tr className="border-t border-line"><th className="p-1.5 font-normal text-ink-2">{t("Габариты")}</th><td className="p-1.5">{bbox(a.bbox_mm)}</td><td className="p-1.5">{bbox(b.bbox_mm)}</td><td className="p-1.5">{bboxDelta(a.bbox_mm, b.bbox_mm, compare.diff?.bbox_delta_mm)}</td></tr>
          <tr className="border-t border-line"><th className="p-1.5 font-normal text-ink-2">{t("Треугольников")}</th><td className="p-1.5">{a.triangles == null ? "—" : num(a.triangles, 0)}</td><td className="p-1.5">{b.triangles == null ? "—" : num(b.triangles, 0)}</td><td className="p-1.5">{pct(a.triangles, b.triangles)}</td></tr>
        </tbody></table>
      {compare.diff?.hausdorff_mm != null && <p className="mt-1 text-xs text-ink-2">{t("Наибольшее расхождение поверхностей: {n} мм", { n: num(compare.diff.hausdorff_mm, 2) })}{compare.diff.hausdorff_p95_mm != null ? ` · ${t("у 95 % точек — до {n} мм", { n: num(compare.diff.hausdorff_p95_mm, 2) })}` : ""}</p>}
    </div>}
    {viewing && <LazyStlViewer conversationId={conversationId} version={version} title={`${title} · ${engineLabel(viewing.engine)}`} formatLabel={t("Вариант {engine} версии v{version}", { engine: engineLabel(viewing.engine), version })} load={() => fetchVariantStl({ conversationId, version, variantId: viewing.id, ...(meshFormat(viewing, compare, version) ?? { format: "preview_mesh" }) })} downloads={[]} noTools onClose={() => setViewing(null)} />}
  </section>;
}
