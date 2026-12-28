import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent } from "react";
import { Frame, Info, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { FullscreenButton } from "../../components/Fullscreen";
import { useFullscreen } from "../../components/fullscreenState";
import { fetchBinary } from "../../studio/formats";
import { t } from "../../i18n/i18n";
import type { PassportItem, PassportSheet } from "../../types/apiTypes/UserFilesTypes";
import { contentBox, drawnBounds, type Box } from "./sheetBounds";

/** Цвет рамки по статусу: ждёт проверки — жёлтая, подтверждено — зелёная, исправлено — синяя */
const BOX_TONE: Record<string, string> = {
  extracted: "var(--color-warning)",
  confirmed: "var(--color-success)",
  corrected: "var(--color-accent)",
};

type Props = {
  fileId: string;
  sheet: PassportSheet;
  items: PassportItem[];
  selected: string | null;
  onSelect: (valueId: string) => void;
  /** Слои наложения поверх рамок (С2: измерения, привязки) — в координатах листа, viewBox 0 0 width height */
  overlay?: (sheet: PassportSheet, zoom: number) => ReactNode;
  /** Лист показан не полностью: строка над листом. Блок родителя на узком экране тогда растёт по содержимому, а эта
   *  минимальная высота области листа (класс Tailwind) держит лист того же размера, что и без строки */
  partialMinH?: string;
};

/** Шаг сдвига стрелками, px окна */
const PAN_STEP = 60;

const MIN_ZOOM = 1;
const MAX_ZOOM = 12;

/**
 * Лист чертежа (GET /user-files/{id}/sheets/{n}: SVG у DXF/DWG, PNG у PDF) и рамки значений поверх него.
 * Рамки — SVG с viewBox листа (width × height в его единицах), поэтому совпадают с картинкой при любом масштабе.
 * Масштаб — колесо или кнопки, сдвиг — перетаскивание; выбранная в списке рамка выводится в центр.
 * Первое открытие и «Вписать» (кнопка, клавиша 0) вписывают нарисованное и рамки с полем 5 %, а не всю область листа.
 * «На весь экран» раскрывает лист на весь экран и вписывает его целиком; Esc или та же кнопка возвращают обратно.
 * С клавиатуры (фокус на листе): + и − — масштаб, 0 — вписать, стрелки — сдвиг.
 * Родитель меняет key при смене листа — состояние (картинка, масштаб) начинается заново. Состояние только своё
 * (без id и общих хранилищ), поэтому два листа можно показать рядом.
 */
export default function SheetView({ fileId, sheet, items, selected, onSelect, overlay, partialMinH }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fit = size.w && size.h ? Math.min(size.w / sheet.width, size.h / sheet.height) : 0;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // ResizeObserver сообщает и начальный размер сразу после observe
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    fetchBinary(`/user-files/${encodeURIComponent(fileId)}/sheets/${sheet.n}`)
      .then((buf) => {
        if (!alive) return;
        // SVG показываем через <img>: скрипты и внешние ссылки в нём браузер не выполняет
        objectUrl = URL.createObjectURL(new Blob([buf], { type: sheet.kind === "svg" ? "image/svg+xml" : "image/png" }));
        setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId, sheet.n, sheet.kind]);

  // Границы нарисованного: undefined — ещё считаем, null — не нашли (вписываем по рамкам или весь лист)
  const [drawn, setDrawn] = useState<Box | null | undefined>(undefined);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    drawnBounds(url, sheet.width, sheet.height)
      .then((b) => { if (alive) setDrawn(b); })
      .catch(() => { if (alive) setDrawn(null); });
    return () => { alive = false; };
  }, [url, sheet.width, sheet.height]);
  const onSheet = items.filter((i) => i.source.sheet_n === sheet.n && i.source.bbox);
  const content = contentBox(drawn ?? null, onSheet.map((i) => i.source.bbox as Box), sheet.width, sheet.height);
  const fitView = () => {
    if (!content || !fit) return { zoom: 1, x: 0, y: 0 };
    const bw = Math.max(content[2] - content[0], sheet.width / 200) * fit;
    const bh = Math.max(content[3] - content[1], sheet.height / 200) * fit;
    const zoom = Math.min(MAX_ZOOM, Math.min(size.w / bw, size.h / bh));
    if (zoom <= MIN_ZOOM * 1.02) return { zoom: MIN_ZOOM, x: 0, y: 0 };
    const cx = offset(size.w, sheet.width * fit) + ((content[0] + content[2]) / 2) * fit;
    const cy = offset(size.h, sheet.height * fit) + ((content[1] + content[3]) / 2) * fit;
    return { zoom, x: size.w / 2 - cx * zoom, y: size.h / 2 - cy * zoom };
  };
  // Пока лист не трогали — вписываем при открытии и при смене размера окна
  const [manual, setManual] = useState(false);
  /** «Вписать» (кнопка, клавиша 0): вписать и снова следить за размером окна, как при первом открытии */
  const refit = () => { setManual(false); setView(fitView()); };
  const fitKey = drawn !== undefined && fit && !manual ? `${size.w}x${size.h}|${content?.join(",")}` : null;
  const [fitted, setFitted] = useState<string | null>(null);
  if (fitKey && fitKey !== fitted) {
    setFitted(fitKey);
    setView(fitView());
  }

  // Полный экран: при входе и выходе лист вписан целиком — выбранная раньше рамка его не увеличивает
  const root = useRef<HTMLDivElement>(null);
  const full = useFullscreen(root);
  const [wasFull, setWasFull] = useState(false);
  const [whole, setWhole] = useState(false);
  if (full.on !== wasFull) {
    setWasFull(full.on);
    setWhole(true);
    setManual(false);
    setView(fitView());
  }

  // Выбранная рамка — в центр окна, с увеличением, если она мелкая. Считаем при смене выбора (не после каждого
  // подтверждения): производное состояние во время рендера, без эффекта.
  const target = items.find((i) => i.value_id === selected && i.source.sheet_n === sheet.n && i.source.bbox);
  const targetKey = target && fit ? `${target.value_id}|${target.source.bbox?.join(",")}|${size.w}x${size.h}` : null;
  const [centered, setCentered] = useState<string | null>(null);
  const sameTarget = whole && target && centered?.startsWith(`${target.value_id}|`);
  if (targetKey && targetKey !== centered && !sameTarget && target?.source.bbox) {
    setCentered(targetKey);
    setWhole(false);
    setManual(true);
    const b = target.source.bbox;
    const bw = Math.max(b[2] - b[0], sheet.width / 200) * fit;
    const bh = Math.max(b[3] - b[1], sheet.height / 200) * fit;
    const cx = offset(size.w, sheet.width * fit) + ((b[0] + b[2]) / 2) * fit;
    const cy = offset(size.h, sheet.height * fit) + ((b[1] + b[3]) / 2) * fit;
    const zoom = Math.max(view.zoom, Math.min(4, (size.w * 0.3) / bw, (size.h * 0.3) / bh));
    setView({ zoom, x: size.w / 2 - cx * zoom, y: size.h / 2 - cy * zoom });
  }

  const zoomAt = (factor: number, px?: number, py?: number) => {
    const el = box.current;
    if (!el) return;
    const cx = px ?? el.clientWidth / 2;
    const cy = py ?? el.clientHeight / 2;
    setManual(true);
    setView((prev) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
      if (zoom === MIN_ZOOM) return { zoom, x: 0, y: 0 };
      const k = zoom / prev.zoom;
      return { zoom, x: cx - (cx - prev.x) * k, y: cy - (cy - prev.y) * k };
    });
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    zoomAt(event.deltaY < 0 ? 1.2 : 1 / 1.2, event.clientX - rect.left, event.clientY - rect.top);
  };
  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) event.currentTarget.setPointerCapture(event.pointerId);
    d.moved = true;
    setManual(true);
    setView((prev) => ({ ...prev, x: d.vx + dx, y: d.vy + dy }));
  };
  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    window.setTimeout(() => { drag.current = null; }, 0);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const pan: Record<string, [number, number]> = { ArrowLeft: [PAN_STEP, 0], ArrowRight: [-PAN_STEP, 0], ArrowUp: [0, PAN_STEP], ArrowDown: [0, -PAN_STEP] };
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "+" || event.key === "=") zoomAt(1.4);
    else if (event.key === "-" || event.key === "_") zoomAt(1 / 1.4);
    else if (event.key === "0") refit();
    else if (pan[event.key]) {
      const [dx, dy] = pan[event.key];
      setManual(true);
      setView((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
    } else return;
    event.preventDefault();
  };

  const boxes = sameBoxOnce(onSheet, selected);
  const stroke = Math.max(sheet.width, sheet.height) / 500;
  const selBox = onSheet.find((i) => i.value_id === selected)?.source.bbox ?? null;

  return (
    <div ref={root} data-sheet-view={sheet.n} data-fullscreen={full.on ? "on" : "off"}
      className={full.on ? "fixed inset-0 z-[90] flex h-full w-full flex-col bg-card p-2" : "flex min-h-0 flex-1 flex-col"}>
      <SheetPartialNote sheet={sheet} />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={box} onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          tabIndex={0} onKeyDown={onKey} role="group" data-sheet-viewport aria-roledescription={t("лист чертежа")}
          aria-label={t("Лист {n}: масштаб + и −, вписать 0, сдвиг стрелками", { n: sheet.n })}
          className={`relative min-h-[260px] flex-1 cursor-grab touch-none overflow-hidden rounded-2xl bg-white ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:cursor-grabbing ${sheet.partial ? partialMinH ?? "" : ""}`}>
          {failed ? (
            <p role="alert" className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-danger">{t("Не удалось загрузить лист")}</p>
          ) : !url ? (
            <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t("Загружаем лист…")}</p>
          ) : (
            <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
              <div className="absolute" style={{ left: offset(size.w, sheet.width * fit), top: offset(size.h, sheet.height * fit), width: sheet.width * fit, height: sheet.height * fit }}>
                <img src={url} alt={t("Лист {n}", { n: sheet.n })} draggable={false} className="absolute inset-0 h-full w-full select-none" />
                <svg data-sheet-boxes viewBox={`0 0 ${sheet.width} ${sheet.height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                  {boxes.map((item) => {
                    const [x0, y0, x1, y1] = item.source.bbox as number[];
                    const on = item.value_id === selected;
                    const pad = stroke * 1.5;
                    return (
                      <rect key={item.value_id} data-box={item.value_id} data-box-status={item.status} data-selected={on || undefined}
                        x={x0 - pad} y={y0 - pad} width={Math.max(x1 - x0, 0) + pad * 2} height={Math.max(y1 - y0, 0) + pad * 2}
                        rx={stroke} fill={BOX_TONE[item.status]} fillOpacity={on ? 0.3 : 0.12} stroke={BOX_TONE[item.status]}
                        strokeWidth={(on ? 2.5 : 1.2) / view.zoom} vectorEffect="non-scaling-stroke"
                        className="cursor-pointer" onClick={() => { if (!drag.current?.moved) onSelect(item.value_id); }}>
                        <title>{item.shown ?? String(item.value ?? "")}</title>
                      </rect>
                    );
                  })}
                  {/* Выбранная рамка — поверх остальных, с обводкой акцентом */}
                  {selBox && (
                    <rect data-box-focus x={selBox[0] - stroke * 4} y={selBox[1] - stroke * 4} width={selBox[2] - selBox[0] + stroke * 8}
                      height={selBox[3] - selBox[1] + stroke * 8} rx={stroke * 2} fill="none" stroke="var(--color-accent)"
                      strokeWidth={2 / view.zoom} strokeDasharray={`${6 / view.zoom} ${4 / view.zoom}`} vectorEffect="non-scaling-stroke" pointerEvents="none" />
                  )}
                </svg>
                {overlay && (
                  <svg data-sheet-overlay viewBox={`0 0 ${sheet.width} ${sheet.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                    {overlay(sheet, view.zoom)}
                  </svg>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="absolute right-2 top-2 flex gap-1 rounded-full bg-card/90 p-1 shadow ring-1 ring-line">
          <button type="button" data-zoom-in onClick={() => zoomAt(1.4)} aria-label={t("Крупнее")} title={t("Крупнее")} className="rounded-full p-1.5 text-ink-2 hover:bg-panel-3"><ZoomIn aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" data-zoom-out onClick={() => zoomAt(1 / 1.4)} aria-label={t("Мельче")} title={t("Мельче")} className="rounded-full p-1.5 text-ink-2 hover:bg-panel-3"><ZoomOut aria-hidden="true" className="h-4 w-4" /></button>
          <button type="button" data-zoom-fit onClick={refit} aria-label={t("Вписать")} title={t("Вписать")} className="rounded-full p-1.5 text-ink-2 hover:bg-panel-3"><Frame aria-hidden="true" className="h-4 w-4" /></button>
          <FullscreenButton on={full.on} onClick={full.toggle} />
        </div>
      </div>
    </div>
  );
}

/** Лист показан не полностью (partial у листа КОМПАС): обычный текст над листом, вне области масштаба — виден при любом
 *  увеличении и на узком экране. Число — только когда сервер его знает (not_shown > 0). */
export function SheetPartialNote({ sheet }: { sheet: PassportSheet }) {
  if (!sheet.partial) return null;
  const n = typeof sheet.not_shown === "number" && sheet.not_shown > 0 ? Math.floor(sheet.not_shown) : 0;
  return (
    <p data-sheet-partial={n || "unknown"}
      className="mb-2 flex items-start gap-1.5 rounded-xl bg-warning-soft px-3 py-1.5 text-xs text-ink ring-1 ring-warning/40 [overflow-wrap:anywhere]">
      <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0 text-warning" strokeWidth={1.8} />
      <span>{n
        ? t("Лист показан не полностью: не показано объектов\u00A0—\u00A0{n}. Сверяйте с исходным чертежом.", { n })
        : t("Лист показан не полностью. Сверяйте с исходным чертежом.")}</span>
    </p>
  );
}

/** У полей штампа одна рамка на всех: рисуем её один раз — за выбранное поле или первое, цвет — «ждёт проверки»,
 *  пока хоть одно поле в ней не проверено. Иначе шесть полупрозрачных рамок сливаются в тёмное пятно. */
function sameBoxOnce(items: PassportItem[], selected: string | null): PassportItem[] {
  const groups = new Map<string, PassportItem[]>();
  for (const i of items) {
    const key = (i.source.bbox as number[]).join(",");
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()].map((g) => {
    const lead = g.find((i) => i.value_id === selected) ?? g[0];
    const status = g.some((i) => i.status === "extracted") ? "extracted" : g.some((i) => i.status === "corrected") ? "corrected" : "confirmed";
    return { ...lead, status };
  });
}

/** Отступ листа внутри окна по одной оси при масштабе 1 (лист вписан и отцентрован) */
function offset(viewport: number, content: number) {
  return Math.max(0, (viewport - content) / 2);
}
