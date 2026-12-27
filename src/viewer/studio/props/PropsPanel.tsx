import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { getLang, getLocale, t } from "../../../i18n/i18n";
import type { StudioToolProps, ViewerContext } from "../types";
import { MATERIALS_TIMEOUT_MS, useGetMaterialsQuery, type Material } from "./materialsApi";
import { meshProps, type MeshProps } from "./meshProps";
import { matchMaterial, useObjectMaterial } from "./objectMaterial";
import SelectBox from "../../../components/SelectBox";

const STORAGE_KEY = "zapusk.studio.material";
const CUSTOM = "custom";
const MARK_COLOR = 0xe5484d;

const fmt = (value: number, digits = 2) =>
  // Без «−0,00»: значения меньше половины последнего разряда — ноль
  (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Число с разумной точностью: 3 значащие после запятой для малых, без дробной части для больших */
const smart = (value: number) => fmt(value, Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 10 ? 1 : 2);

// Выбор пользователя запоминается для каждого объекта отдельно: чужой выбор не перекрывает материал объекта
const storageKey = (conversationId: string) => `${STORAGE_KEY}:${conversationId}`;
function readStored(conversationId: string): string | null {
  try { return localStorage.getItem(storageKey(conversationId)); } catch { return null; }
}
function store(conversationId: string, code: string) {
  try { localStorage.setItem(storageKey(conversationId), code); } catch { /* недоступен */ }
}

/** Причина, по которой справочник не пришёл: предел ожидания, нет связи или ответ сервера */
function materialsErrorText(error: unknown) {
  const status = (error as { status?: unknown } | undefined)?.status;
  if (status === "TIMEOUT_ERROR") return t("Справочник материалов не ответил за {sec} с.", { sec: MATERIALS_TIMEOUT_MS / 1000 });
  if (status === "FETCH_ERROR") return t("Нет связи с сервером, справочник материалов не загружен.");
  if (typeof status === "number") return t("Справочник материалов недоступен (ошибка {code}).", { code: status });
  return t("Справочник материалов недоступен.");
}

const materialName = (m: Material) => `${m.name} — ${m.condition}, ${m.code}`;

/** Масса: m[кг] = V[мм³] · 1e-9 · ρ[кг/м³] */
function massText(volumeMm3: number, density: number) {
  const kg = volumeMm3 * 1e-9 * density;
  return kg >= 1 ? t("{value} кг", { value: fmt(kg, 3) }) : t("{value} г", { value: smart(kg * 1000) });
}

/** Метка центра масс и подсветка свободных рёбер в сцене */
function usePropsScene(viewer: ViewerContext, props: MeshProps, showBoundary: boolean) {
  useEffect(() => {
    const group = new THREE.Group();
    const size = viewer.geometry.boundingSphere?.radius ?? 50;
    const dotMaterial = new THREE.MeshBasicMaterial({ color: MARK_COLOR, depthTest: false, transparent: true });
    const dot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.015, 16, 12), dotMaterial);
    dot.position.copy(props.centroid).applyMatrix4(viewer.mesh.matrixWorld);
    dot.renderOrder = 999;
    group.add(dot);
    let lines: THREE.LineSegments | null = null;
    if (showBoundary && props.boundary.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(props.boundary, 3));
      lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: MARK_COLOR, depthTest: false, transparent: true }));
      lines.renderOrder = 999;
      group.add(lines);
    }
    viewer.scene.add(group);
    const label = document.createElement("div");
    label.className = "absolute left-0 top-0 whitespace-nowrap rounded-md bg-card/95 px-1.5 py-0.5 text-[11px] font-medium text-ink shadow-sm ring-1 ring-line";
    label.dataset.propsLabel = "centroid";
    label.textContent = t("Центр масс");
    viewer.overlay.appendChild(label);
    const v = new THREE.Vector3();
    const place = () => {
      v.copy(dot.position).project(viewer.camera);
      label.style.display = v.z < 1 ? "" : "none";
      const x = ((v.x + 1) / 2) * viewer.overlay.clientWidth;
      const y = ((1 - v.y) / 2) * viewer.overlay.clientHeight;
      label.style.transform = `translate(${x + 10}px, ${y - 10}px)`;
    };
    place();
    const off = viewer.onFrame(place);
    return () => {
      off();
      label.remove();
      viewer.scene.remove(group);
      dot.geometry.dispose();
      dotMaterial.dispose();
      if (lines) {
        lines.geometry.dispose();
        (lines.material as THREE.Material).dispose();
      }
    };
  }, [viewer, props, showBoundary]);
}

/** T121: объём, площадь, центр масс, масса по материалу из справочника, замкнутость сетки */
export default function PropsPanel({ viewer, model }: StudioToolProps) {
  const props = useMemo(() => {
    const geometry = viewer.geometry.index ? viewer.geometry.toNonIndexed() : viewer.geometry;
    return meshProps(geometry.getAttribute("position").array as ArrayLike<number>);
  }, [viewer]);
  const materials = useGetMaterialsQuery(getLang());
  const items = useMemo(() => materials.data?.items ?? [], [materials.data]);
  const [code, setCode] = useState<string | null>(() => readStored(model.conversationId));
  const objectMaterial = useObjectMaterial(model);
  const objectMatch = matchMaterial(items, objectMaterial.material);
  const [customDensity, setCustomDensity] = useState("7850");
  const [showBoundary, setShowBoundary] = useState(true);
  usePropsScene(viewer, props, showBoundary);

  // Выбранный материал: сохранённый для объекта, иначе материал объекта (params CAD или беседы),
  // иначе первый «по умолчанию для сплава»
  const stored = code === CUSTOM ? null : items.find((m) => m.code === code) ?? null;
  const selected: Material | null = code === CUSTOM ? null
    : stored ?? objectMatch ?? items.find((m) => m.default_for_alloy) ?? items[0] ?? null;
  const origin = code === CUSTOM || stored ? "user" : objectMatch ? "object" : objectMaterial.pending ? "pending" : "fallback";
  const selectValue = code === CUSTOM ? CUSTOM : selected?.code ?? "";
  const custom = Number(customDensity.replace(",", "."));
  const density = code === CUSTOM ? (Number.isFinite(custom) && custom > 0 ? custom : null) : selected?.density_kg_m3 ?? null;

  // Полное название под списком и во всплывающей подсказке: в закрытом списке длинное состояние обрезается многоточием
  const fullName = selected && code !== CUSTOM ? materialName(selected) : code === CUSTOM ? t("Своя плотность…") : "";

  const alloys = useMemo(() => {
    const groups = new Map<string, Material[]>();
    for (const m of items) groups.set(m.name, [...(groups.get(m.name) ?? []), m]);
    return [...groups.entries()];
  }, [items]);

  const center = viewer.toCad(props.centroid.clone().applyMatrix4(viewer.mesh.matrixWorld));
  const { x, y, z } = viewer.info.size;
  const openNote = !props.closed;

  return (
    <div className="space-y-4 text-sm" data-props-panel>
      <div data-props-closed={props.closed ? "yes" : "no"}
        className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[13px] ${props.closed ? "bg-panel-2 text-ink" : "bg-warning-soft text-ink"}`}>
        {props.closed
          ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
        <div>
          <p className="font-medium">{props.closed ? t("Сетка замкнута") : t("Сетка не замкнута")}</p>
          {openNote && (
            <p className="mt-0.5 text-xs text-ink-2">
              {t("Свободных рёбер: {open}, рёбер с тремя гранями и больше: {multi}. Объём и масса приблизительные.", { open: props.boundaryEdges, multi: props.nonManifoldEdges })}
            </p>
          )}
          {props.inverted && <p className="mt-0.5 text-xs text-ink-2">{t("Грани сетки вывернуты; объём взят по модулю.")}</p>}
          {props.degenerate > 0 && <p className="mt-0.5 text-xs text-ink-2">{t("Вырожденных треугольников: {n}", { n: props.degenerate })}</p>}
          {openNote && props.boundary.length > 0 && (
            <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" checked={showBoundary} onChange={(e) => setShowBoundary(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--color-accent-strong)]" />
              {t("Подсветить свободные рёбра")}
            </label>
          )}
        </div>
      </div>

      <dl className="space-y-1.5 rounded-xl bg-panel-2 px-3 py-2.5 text-[13px]">
        <Row label={t("Объём")} value={t("{value} см³", { value: fmt(props.volume / 1000, 2) })} sub={t("{value} мм³", { value: fmt(props.volume, 0) })} id="volume" />
        <Row label={t("Площадь поверхности")} value={t("{value} см²", { value: fmt(props.area / 100, 2) })} sub={t("{value} мм²", { value: fmt(props.area, 0) })} id="area" />
        <Row label={t("Центр масс")} value={`${fmt(center.x, 2)}; ${fmt(center.y, 2)}; ${fmt(center.z, 2)}`} sub={t("X; Y; Z, мм")} id="centroid" />
        <Row label={t("Габариты")} value={t("{x} × {y} × {z} мм", { x: smart(x), y: smart(y), z: smart(z) })} id="size" />
        <Row label={t("Треугольников")} value={props.triangles.toLocaleString(getLocale())} id="triangles" />
      </dl>

      <div className="space-y-2">
        <label htmlFor="studio-material" className="block text-xs text-muted">{t("Материал")}</label>
        {materials.isLoading ? (
          <p className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" />{t("Загружаем справочник материалов…")}</p>
        ) : (
          <SelectBox id="studio-material" value={selectValue} data-props-material title={fullName}
            data-props-material-origin={origin}
            onChange={(e) => { setCode(e.target.value); store(model.conversationId, e.target.value); }}
            variant="compact" className="!rounded-lg !pl-2.5 !pr-8 sm:!text-[13px] [text-overflow:ellipsis]">
            {alloys.map(([name, list]) => (
              <optgroup key={name} label={name}>
                {list.map((m) => (
                  <option key={m.code} value={m.code} title={materialName(m)}>{`${m.name} — ${m.condition} · ${fmt(m.density_g_cm3, 2)} ${t("г/см³")}`}</option>
                ))}
              </optgroup>
            ))}
            <option value={CUSTOM}>{t("Своя плотность…")}</option>
          </SelectBox>
        )}
        {selected && code !== CUSTOM && (
          <p className="text-xs text-ink-2" data-props-material-name>{fullName}</p>
        )}
        {origin === "object" && (
          <p className="text-xs text-muted" data-props-material-note>{t("По материалу объекта: {name}", { name: objectMatch?.name ?? "" })}</p>
        )}
        {origin === "fallback" && objectMaterial.material && items.length > 0 && (
          <p className="text-xs text-muted" data-props-material-note>{t("Материал объекта «{name}» не найден в справочнике — выбран первый.", { name: objectMaterial.material })}</p>
        )}
        {materials.isError && (
          <div className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-ink" role="alert">
            <span data-props-materials-error>{materialsErrorText(materials.error)}</span>{" "}
            {t("Можно указать свою плотность.")}{" "}
            <button type="button" onClick={() => void materials.refetch()} className="font-medium text-accent-text hover:underline">{t("Повторить")}</button>
          </div>
        )}
        {code === CUSTOM && (
          <label className="flex items-center gap-2 text-[13px] text-ink">
            {t("Плотность")}
            <input type="number" min={1} step={10} value={customDensity} onChange={(e) => setCustomDensity(e.target.value)} data-props-density
              className="w-24 rounded-md bg-card px-2 py-1 text-right text-[13px] ring-1 ring-line" />
            {t("кг/м³")}
          </label>
        )}
      </div>

      <dl className="space-y-1.5 rounded-xl bg-accent-soft px-3 py-2.5 text-[13px]">
        <Row label={t("Масса")} value={density ? massText(props.volume, density) : "—"} sub={density ? t("ρ = {value} кг/м³", { value: fmt(density, 0) }) : undefined} id="mass" strong />
      </dl>

      {selected && code !== CUSTOM && (
        <div className="space-y-1 text-xs text-ink-2" data-props-source>
          <p>{t("Плотность при {t} °C: {value} г/см³, {code}.", { t: fmt(materials.data?.reference_temperature_c ?? 20, 0), value: fmt(selected.density_g_cm3, 2), code: selected.code })}</p>
          {selected.density_note && <p className="text-muted">{selected.density_note}</p>}
          {selected.sources.map((s) => (
            <a key={s.ref + s.url} href={s.url} target="_blank" rel="noreferrer" className="flex items-start gap-1 text-accent-text hover:underline">
              <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{s.ref} {s.label}</span>
            </a>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">{t("Считается по сетке STL для однородного тела; координаты — в системе исходного файла.")}</p>
    </div>
  );
}

function Row({ label, value, sub, id, strong }: { label: string; value: string; sub?: string; id: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">
        <span className={`${strong ? "text-base font-semibold" : "font-medium"} text-ink`} data-props-value={id}>{value}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </dd>
    </div>
  );
}
