import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { Loader2 } from "lucide-react";
import SelectBox from "../../../components/SelectBox";
import { useGetCadVersionsQuery } from "../../../api/repository/CadApi";
import { useLocalizedCapabilities } from "../../../glossary/capabilityLabels";
import type { CadState } from "../../../types/apiTypes/CadTypes";
import { getLocale, t } from "../../../i18n/i18n";
import { parseStl } from "../../stlScene";
import { fetchStl } from "../../stlSource";
import type { StudioToolProps } from "../types";
import { CompareScene, OTHER_COLOR, type CompareAlign, type CompareMode } from "./compareScene";
import { diffRows, meshStats, type DiffRow, type DiffValue, type MeshStats } from "./diff";

// Подписи физических величин отчёта генерации (Physics); параметры — из /capabilities
const PHYSICS: Record<string, [string, string]> = {
  T_flame_K: ["Температура пламени", "K"],
  T_chamber_K: ["Температура в камере", "K"],
  T_wall_max_K: ["Макс. температура стенки", "K"],
  t_wall_mm: ["Толщина стенки", "мм"],
  sigma_vm_MPa: ["Напряжения по Мизесу", "MPa"],
  Isp_vac_s: ["Удельный импульс в вакууме", "с"],
  c_star_m_s: ["Характеристическая скорость c*", "м/с"],
  R_throat_mm: ["Радиус критики", "мм"],
  R_chamber_mm: ["Радиус камеры", "мм"],
  "bounding_box_mm.x": ["Габарит X (расчёт)", "мм"],
  "bounding_box_mm.y": ["Габарит Y (расчёт)", "мм"],
  "bounding_box_mm.z": ["Габарит Z (расчёт)", "мм"],
};

const num = (v: number, digits = 2) => v.toLocaleString(getLocale(), { maximumFractionDigits: digits });
const cell = (v: DiffValue) => (v === undefined || v === null ? "—" : typeof v === "number" ? num(v, 4) : typeof v === "boolean" ? (v ? t("Да") : t("Нет")) : String(v));
const signed = (v: number, digits = 2) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${num(Math.abs(v), digits)}`;

type Loaded = { version: number; stats: MeshStats } | null;

/** Сравнение двух версий CAD (T125): наложение или рядом, разница габаритов, объёма и параметров. */
export default function ComparePanel({ viewer, model }: StudioToolProps) {
  const { data, isLoading, isError, refetch } = useGetCadVersionsQuery(model.conversationId);
  const { data: caps } = useLocalizedCapabilities();
  const versions = useMemo(() => [...(data?.items ?? [])].sort((a, b) => b.version - a.version), [data]);
  const current = versions.find((v) => v.version === model.version);
  const others = versions.filter((v) => v.version !== model.version);
  const fallback = useMemo(() => {
    const base = current?.base_version;
    if (base != null && others.some((v) => v.version === base)) return base;
    return (others.find((v) => v.version < model.version) ?? others[0])?.version ?? null;
  }, [current, others, model.version]);
  const [picked, setPicked] = useState<number | null>(null);
  const otherVersion = picked ?? fallback;
  const other = versions.find((v) => v.version === otherVersion);

  const [mode, setMode] = useState<CompareMode>("overlay");
  const [align, setAlign] = useState<CompareAlign>("cad");
  const [showMain, setShowMain] = useState(true);
  const [showOther, setShowOther] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [stlError, setStlError] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const sceneRef = useRef<CompareScene | null>(null);
  const mainStats = useMemo(() => meshStats(viewer.geometry, viewer.info.size), [viewer]);

  // Загрузка STL второй версии и добавление в сцену
  useEffect(() => {
    if (otherVersion == null) return;
    let alive = true;
    let scene: CompareScene | null = null;
    fetchStl(model.conversationId, otherVersion)
      .then((buf) => {
        if (!alive) return;
        const { geometry, info } = parseStl(buf);
        scene = new CompareScene(viewer, geometry, info.center);
        sceneRef.current = scene;
        setStlError(null);
        setLoaded({ version: otherVersion, stats: meshStats(geometry, info.size) });
      })
      .catch(() => alive && setStlError(otherVersion));
    return () => {
      alive = false;
      scene?.dispose();
      if (sceneRef.current === scene) sceneRef.current = null;
      setLoaded(null);
    };
  }, [viewer, model.conversationId, otherVersion, attempt]);

  const ready = loaded !== null && loaded.version === otherVersion;
  useEffect(() => {
    if (ready) sceneRef.current?.layout(mode, align);
  }, [ready, mode, align]);
  useEffect(() => {
    if (ready) sceneRef.current?.setVisible(mode === "side" || showMain, mode === "side" || showOther);
  }, [ready, mode, showMain, showOther]);

  // Подписи версий над моделями
  const mainTag = useRef<HTMLSpanElement>(null);
  const otherTag = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ready) return;
    const v = new THREE.Vector3();
    return viewer.onFrame(() => {
      const s = sceneRef.current;
      if (!s) return;
      s.syncClipping();
      const { main, other: o } = s.anchors();
      const w = viewer.overlay.clientWidth, h = viewer.overlay.clientHeight;
      const place = (el: HTMLSpanElement | null, p: THREE.Vector3, show: boolean) => {
        if (!el) return;
        v.copy(p).project(viewer.camera);
        const visible = show && v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
        el.style.opacity = visible ? "1" : "0";
        el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, calc(-100% - 8px))`;
      };
      // В наложении модели совпадают — подписи не нужны, цвета объясняет ключ в углу
      place(mainTag.current, main, mode === "side");
      place(otherTag.current, o, mode === "side");
    });
  }, [ready, viewer, mode]);

  const labels = useMemo(() => {
    const product = caps?.products.find((p) => p.id === (current?.params.product_id ?? "engine_assembly"));
    return new Map((product?.fields ?? []).map((f) => [f.key, f]));
  }, [caps, current]);
  const rowLabel = (r: DiffRow): [string, string] => {
    if (r.group === "physics") {
      const p = PHYSICS[r.path];
      return p ? [t(p[0]), p[1] === "мм" || p[1] === "с" || p[1] === "м/с" ? t(p[1]) : p[1]] : [r.path, ""];
    }
    const f = labels.get(r.path) ?? labels.get(r.path.split(".").pop() ?? "");
    return f ? [f.label, f.unit ?? ""] : [r.path, ""];
  };

  const rows = useMemo(() => (current && other ? diffRows(other, current) : []), [current, other]);
  const changed = rows.filter((r) => r.changed);
  const shownRows = onlyChanged ? changed : rows;

  const vA = otherVersion ?? 0;
  const vB = model.version;

  if (isLoading) return <p className="flex items-center gap-2 py-4 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" />{t("Загрузка версий…")}</p>;
  if (isError)
    return (
      <div role="alert" className="flex flex-col items-start gap-2 py-2 text-sm text-danger-strong">
        {t("Не удалось загрузить версии модели.")}
        <button type="button" onClick={() => refetch()} className="rounded-full bg-card px-3 py-1 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
      </div>
    );
  if (!others.length) return <p data-testid="compare-empty" className="py-2 text-sm text-muted">{t("У объекта одна версия модели — сравнивать пока не с чем.")}</p>;

  const segBase = "flex-1 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors";
  const label = "mb-1 block text-xs font-medium text-muted";
  const dateOf = (v: CadState) => new Date(v.created_at).toLocaleDateString(getLocale(), { day: "numeric", month: "short" });

  const geomRows: { key: string; name: string; unit: string; a: number; b: number; digits: number }[] = loaded
    ? [
        { key: "x", name: t("Габарит X"), unit: t("мм"), a: loaded.stats.x, b: mainStats.x, digits: 1 },
        { key: "y", name: t("Габарит Y"), unit: t("мм"), a: loaded.stats.y, b: mainStats.y, digits: 1 },
        { key: "z", name: t("Габарит Z"), unit: t("мм"), a: loaded.stats.z, b: mainStats.z, digits: 1 },
        { key: "volume", name: t("Объём"), unit: t("см³"), a: loaded.stats.volume / 1000, b: mainStats.volume / 1000, digits: 1 },
        { key: "area", name: t("Площадь поверхности"), unit: t("см²"), a: loaded.stats.area / 100, b: mainStats.area / 100, digits: 1 },
        { key: "triangles", name: t("Треугольников"), unit: "", a: loaded.stats.triangles, b: mainStats.triangles, digits: 0 },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4 text-sm text-ink" data-testid="compare-panel">
      <div>
        <label className={label} htmlFor="compare-version">{t("Сравнить v{version} с версией", { version: vB })}</label>
        <SelectBox id="compare-version" variant="compact" value={otherVersion ?? ""} onChange={(e) => setPicked(Number(e.target.value))}>
          {others.map((v) => (
            <option key={v.version} value={v.version}>
              v{v.version} · {dateOf(v)}{v.version === current?.base_version ? ` · ${t("исходная")}` : ""}
            </option>
          ))}
        </SelectBox>
      </div>

      <div role="radiogroup" aria-label={t("Вид сравнения")} className="flex gap-1 rounded-full bg-panel p-1">
        {(["overlay", "side"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} data-compare-mode={m} onClick={() => setMode(m)}
            className={`${segBase} ${mode === m ? "bg-card text-ink shadow-[0_1px_3px_rgb(0_0_0/0.12)] ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
            {m === "overlay" ? t("Наложение") : t("Рядом")}
          </button>
        ))}
      </div>

      {mode === "overlay" && (
        <div className="flex flex-col gap-3">
          <div>
            <label className={label} htmlFor="compare-align">{t("Совмещение")}</label>
            <SelectBox id="compare-align" variant="compact" value={align} onChange={(e) => setAlign(e.target.value as CompareAlign)}>
              <option value="cad">{t("По координатам CAD")}</option>
              <option value="center">{t("По центрам габаритов")}</option>
            </SelectBox>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={showMain} onChange={(e) => setShowMain(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
              <span className="h-3 w-3 rounded-sm bg-[#a9b0ba] ring-1 ring-line-strong" />v{vB} · {t("текущая")}
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={showOther} onChange={(e) => setShowOther(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
              <span className="h-3 w-3 rounded-sm ring-1 ring-line-strong" style={{ background: OTHER_COLOR }} />v{vA}
            </label>
          </div>
        </div>
      )}

      {stlError === otherVersion && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">
          {t("Не удалось загрузить STL версии v{version}.", { version: vA })}
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className="rounded-full bg-card px-3 py-1 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
        </div>
      )}
      {!ready && stlError !== otherVersion && <p className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" />{t("Загрузка модели…")}</p>}

      {ready && (
        <section aria-labelledby="compare-geom">
          <h4 id="compare-geom" className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{t("Габариты и геометрия")}</h4>
          <table className="w-full text-[13px] tabular-nums" data-testid="compare-geometry">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1 pr-2 font-normal" />
                <th className="py-1 pr-2 text-right font-normal">v{vA}</th>
                <th className="py-1 pr-2 text-right font-normal">v{vB}</th>
                <th className="py-1 text-right font-normal">Δ</th>
              </tr>
            </thead>
            <tbody>
              {geomRows.map((r) => {
                const d = r.b - r.a;
                const tiny = Math.abs(d) < (r.digits ? 0.05 : 0.5);
                const pct = r.a ? (d / r.a) * 100 : 0;
                return (
                  <tr key={r.key} data-row={r.key} className="border-t border-line">
                    <th className="py-1.5 pr-2 text-left font-normal text-ink-2">{r.name}{r.unit ? `, ${r.unit}` : ""}</th>
                    <td className="py-1.5 pr-2 text-right">{num(r.a, r.digits)}</td>
                    <td className="py-1.5 pr-2 text-right">{num(r.b, r.digits)}</td>
                    <td className={`py-1.5 text-right ${tiny ? "text-muted" : "font-medium"}`}>
                      {tiny ? "—" : signed(d, r.digits)}
                      {!tiny && r.a !== 0 && <span className="block text-[11px] font-normal text-muted">{signed(pct, 1)}%</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-muted">{t("Объём и площадь — по сетке STL.")}</p>
        </section>
      )}

      {current && other && (
        <section aria-labelledby="compare-params">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h4 id="compare-params" className="text-xs font-medium uppercase tracking-wide text-muted">{t("Параметры")}</h4>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-2">
              <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--color-accent-strong)]" />
              {t("Только изменённые")}
            </label>
          </div>
          <p className="mb-1.5 text-[13px]" data-testid="compare-changed">
            {changed.length ? t("Изменено {n} из {total}", { n: changed.length, total: rows.length }) : t("Параметры версий совпадают")}
          </p>
          {shownRows.length > 0 && (
            <table className="w-full text-[13px] tabular-nums" data-testid="compare-params-table">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1 pr-2 font-normal" />
                  <th className="py-1 pr-2 text-right font-normal">v{vA}</th>
                  <th className="py-1 text-right font-normal">v{vB}</th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((r) => {
                  const [name, unit] = rowLabel(r);
                  return (
                    <tr key={`${r.group}:${r.path}`} data-param={r.path} className={`border-t border-line align-top ${r.changed ? "" : "text-muted"}`}>
                      <th className="w-1/2 break-words py-1.5 pr-2 text-left font-normal text-ink-2">
                        {name}{unit ? `, ${unit}` : ""}
                        {r.group === "physics" && <span className="block text-[11px] text-muted">{t("расчёт")}</span>}
                      </th>
                      <td className={`py-1.5 pr-2 text-right ${typeof r.a === "number" ? "whitespace-nowrap" : "break-words"}`}>{cell(r.a)}</td>
                      <td className={`py-1.5 text-right ${typeof r.b === "number" ? "whitespace-nowrap" : "break-words"} ${r.changed ? "font-medium" : ""}`}>
                        {cell(r.b)}
                        {r.delta !== undefined && r.changed && (
                          <span className="block whitespace-nowrap text-[11px] font-normal text-muted">
                            {signed(r.delta, 4)}
                            {r.pct !== undefined && <span className="block">{signed(r.pct, 1)}%</span>}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      {ready &&
        createPortal(
          <>
            <span ref={mainTag} data-testid="compare-tag-main" className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-full bg-card/90 px-2.5 py-1 text-xs font-medium text-ink shadow ring-1 ring-line transition-opacity">
              v{vB} · {t("текущая")}
            </span>
            <span ref={otherTag} data-testid="compare-tag-other" className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-[#1f1300] shadow transition-opacity" style={{ background: OTHER_COLOR, opacity: 0 }}>
              v{vA}
            </span>
            {mode === "overlay" && (
              <span data-testid="compare-key" className="pointer-events-auto absolute left-2 top-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-card/90 px-3 py-2 text-xs text-ink shadow-[0_4px_16px_rgb(0_0_0/0.12)] ring-1 ring-line sm:left-3 sm:top-3">
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-[#a9b0ba] ring-1 ring-line-strong" />v{vB} · {t("текущая")}</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm ring-1 ring-line-strong" style={{ background: OTHER_COLOR }} />v{vA}</span>
              </span>
            )}
          </>,
          viewer.overlay,
        )}
    </div>
  );
}
