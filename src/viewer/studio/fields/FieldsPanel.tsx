import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileUp, FlaskConical, MapPin } from "lucide-react";
import SelectBox from "../../../components/SelectBox";
import { t } from "../../../i18n/i18n";
import type { StudioToolProps } from "../types";
import { layoutLabels } from "../labelLayout";
import { COLORMAPS, type ColormapId } from "./colormaps";
import FieldLegend from "./FieldLegend";
import { fmtMm, fmtValue } from "./fmt";
import { FieldFormatError, parseFieldSet, unitConverter, unitLabel, unitOptions, type FieldSet, type ResultField } from "./format";
import { cadCorners, cornerValues, fieldStats, valueAt } from "./mapping";
import { FieldOverlay } from "./overlay";
import { makeTestFieldSet } from "./testData";

const BANDS = [
  { v: 0, label: "Плавная" },
  { v: 6, label: "6 ступеней" },
  { v: 10, label: "10 ступеней" },
  { v: 16, label: "16 ступеней" },
];

const defaultColormap = (f: ResultField): ColormapId =>
  f.signed || f.colormap === "diverging" ? "coolwarm" : f.colormap === "rainbow" ? "rainbow" : "viridis";

type Probe = { x: number; y: number; value: number } | null;

/** Файл zapusk.fields/1 → набор полей; ошибка — готовый текст для пользователя */
async function readFieldFile(file: File, triangles: number): Promise<FieldSet> {
  try {
    return parseFieldSet(JSON.parse(await file.text()), triangles);
  } catch (e) {
    throw new Error(e instanceof FieldFormatError ? t(e.key, e.params) : e instanceof SyntaxError ? t("Файл не является корректным JSON") : t("Не удалось прочитать файл"), { cause: e });
  }
}

type Start = { set: FieldSet; fileName: string | null };

/**
 * Поля результатов поверх модели (T124). T151-12: результатов расчёта у версии может не быть —
 * тогда пустое состояние: загрузить свой файл полей или явно включить тестовые данные (не расчёт).
 */
export default function FieldsPanel(props: StudioToolProps) {
  const { viewer, model } = props;
  const [start, setStart] = useState<Start | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  if (start) return <FieldsView {...props} initial={start.set} initialFileName={start.fileName} />;
  const onFile = async (file: File) => {
    setError(null);
    try {
      setStart({ set: await readFieldFile(file, viewer.info.triangles), fileName: file.name });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const showTest = () => {
    const cad = cadCorners(viewer.mesh, viewer.toCad);
    setStart({ set: makeTestFieldSet(cad, { conversationId: model.conversationId, version: model.version }), fileName: null });
  };
  const btn = "flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-[13px] font-medium ring-1 ring-line hover:bg-panel-3";
  return (
    <div className="flex flex-col gap-3 text-sm text-ink" data-testid="fields-panel" data-fields-empty>
      <p data-testid="fields-source" className="rounded-xl bg-panel px-3 py-2 text-[13px] text-ink-2">
        <b className="font-medium text-ink">{t("Поля результатов не загружены")}</b>
        <br />
        {t("Поля температуры, напряжений и перемещений появятся здесь, когда будут получены из расчёта. Можно загрузить свой файл полей.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label={t("Загрузить поля (JSON)")} data-testid="fields-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
        <button type="button" onClick={() => fileRef.current?.click()} className={btn}>
          <FileUp className="h-4 w-4" strokeWidth={1.8} />
          {t("Загрузить поля (JSON)")}
        </button>
        <button type="button" data-testid="fields-show-test" onClick={showTest} className={btn}>
          <FlaskConical className="h-4 w-4" strokeWidth={1.8} />
          {t("Показать тестовые данные")}
        </button>
      </div>
      <p className="text-xs text-muted">{t("Формат zapusk.fields/1: значения по углам, треугольникам или узлам расчётной сетки.")} {t("Тестовые данные строятся по координатам модели и не являются результатом расчёта.")}</p>
      {error && <p role="alert" data-testid="fields-error" className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">{error}</p>}
    </div>
  );
}

function FieldsView({ viewer, model, initial, initialFileName }: StudioToolProps & { initial: FieldSet; initialFileName: string | null }) {
  const cad = useMemo(() => cadCorners(viewer.mesh, viewer.toCad), [viewer]);
  const [set, setSet] = useState<FieldSet>(initial);
  const [fileName, setFileName] = useState<string | null>(initialFileName);
  const [error, setError] = useState<string | null>(null);
  const [fieldId, setFieldId] = useState(set.fields[0].id);
  const field = set.fields.find((f) => f.id === fieldId) ?? set.fields[0];

  const [colormap, setColormap] = useState<ColormapId>(defaultColormap(field));
  const [bands, setBands] = useState(10);
  const [unit, setUnit] = useState(field.unit);
  const [auto, setAuto] = useState(true);
  const [manual, setManual] = useState<{ min: string; max: string }>({ min: "", max: "" });
  const [markers, setMarkers] = useState(true);
  const [probe, setProbe] = useState<Probe>(null);

  const selectField = (f: ResultField) => {
    setFieldId(f.id);
    setColormap(defaultColormap(f));
    setUnit(f.unit);
    setAuto(true);
  };

  const base = useMemo(() => cornerValues(field, cad), [field, cad]);
  const conv = useMemo(() => unitConverter(field, unit), [field, unit]);
  const values = useMemo(() => (unit === field.unit ? base : base.map(conv.to)), [base, conv, unit, field.unit]);
  const stats = useMemo(() => fieldStats(values), [values]);
  const limit = field.limit === undefined ? undefined : conv.to(field.limit);

  const autoRange = useMemo(() => {
    if (field.signed || colormap === "coolwarm") {
      const m = Math.max(Math.abs(stats.min), Math.abs(stats.max)) || 1;
      return { min: -m, max: m };
    }
    return stats.max > stats.min ? { min: stats.min, max: stats.max } : { min: stats.min - 1, max: stats.max + 1 };
  }, [stats, field.signed, colormap]);
  const manualMin = Number(manual.min.replace(",", "."));
  const manualMax = Number(manual.max.replace(",", "."));
  const manualOk = manual.min !== "" && manual.max !== "" && Number.isFinite(manualMin) && Number.isFinite(manualMax) && manualMax > manualMin;
  const range = !auto && manualOk ? { min: manualMin, max: manualMax } : autoRange;

  // Раскраска модели: создаётся один раз, всё восстанавливается при закрытии инструмента
  const overlayRef = useRef<FieldOverlay | null>(null);
  useEffect(() => {
    const o = new FieldOverlay(viewer);
    overlayRef.current = o;
    return () => {
      o.dispose();
      overlayRef.current = null;
    };
  }, [viewer]);
  useEffect(() => {
    const o = overlayRef.current;
    if (!o) return;
    o.setValues(values);
    o.apply({ min: range.min, max: range.max, colormap, bands });
  }, [values, range.min, range.max, colormap, bands]);
  useEffect(() => {
    overlayRef.current?.setMarkers(
      [
        { index: stats.minIndex, color: "#2563eb" },
        { index: stats.maxIndex, color: "#dc2626" },
      ],
      markers,
    );
  }, [stats, markers]);

  // Значение под курсором
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  useEffect(() => {
    const el = viewer.renderer.domElement;
    let raf = 0;
    let last: PointerEvent | null = null;
    const run = () => {
      raf = 0;
      if (!last) return;
      const hit = viewer.pick(last.clientX, last.clientY);
      const box = viewer.overlay.getBoundingClientRect();
      if (!hit || hit.object !== viewer.mesh) return setProbe(null);
      setProbe({ x: last.clientX - box.left, y: last.clientY - box.top, value: valueAt(hit, viewer.geometry, valuesRef.current) });
    };
    const move = (e: PointerEvent) => {
      if (e.buttons) return setProbe(null); // во время вращения подсказка мешает
      last = e;
      if (!raf) raf = requestAnimationFrame(run);
    };
    const leave = () => {
      last = null;
      setProbe(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [viewer]);

  // Подсказка ставится общим разнесением подписей Студии: не заходит на легенду и за край вида
  const tipRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (probe && tipRef.current) layoutLabels(viewer.overlay, [{ el: tipRef.current, x: probe.x, y: probe.y }]);
  }, [probe, viewer]);

  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = async (file: File) => {
    setError(null);
    try {
      const parsed = await readFieldFile(file, viewer.info.triangles);
      setSet(parsed);
      setFileName(file.name);
      selectField(parsed.fields[0]);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const loadTest = () => {
    const s = makeTestFieldSet(cad, { conversationId: model.conversationId, version: model.version });
    setSet(s);
    setFileName(null);
    setError(null);
    selectField(s.fields[0]);
  };

  const at = (i: number) => (i < 0 ? null : { x: cad[i * 3], y: cad[i * 3 + 1], z: cad[i * 3 + 2] });
  const minAt = at(stats.minIndex);
  const maxAt = at(stats.maxIndex);
  const u = unitLabel(unit);
  const isTest = set.source.kind === "test";
  const reserve = limit !== undefined && stats.max > 0 && field.quantity === "stress" ? limit / stats.max : undefined;

  const label = "mb-1 block text-xs font-medium text-muted";
  const units = unitOptions(field);

  return (
    <div className="flex flex-col gap-4 text-sm text-ink" data-testid="fields-panel">
      {isTest ? (
        <p data-testid="fields-source" className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-[13px] text-ink">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
          <span>
            <b className="font-medium">{t("Тестовые данные — не результат расчёта")}</b>
            <br />
            <span className="text-ink-2">{t("Поля построены по координатам модели, чтобы проверить отображение.")}</span>
          </span>
        </p>
      ) : (
        <p data-testid="fields-source" className="rounded-xl bg-panel px-3 py-2 text-[13px] text-ink-2">
          {set.source.kind === "fem" ? t("Расчёт МКЭ") : t("Импорт из файла")}
          {set.source.solver ? ` · ${set.source.solver}` : ""}
          {fileName ? ` · ${fileName}` : ""}
          {set.source.run_id ? ` · ${set.source.run_id}` : ""}
        </p>
      )}

      <div>
        <label className={label} htmlFor="fields-field">{t("Поле")}</label>
        <SelectBox id="fields-field" variant="compact" value={field.id} onChange={(e) => selectField(set.fields.find((f) => f.id === e.target.value)!)}>
          {set.fields.map((f) => (
            <option key={f.id} value={f.id}>{t(f.name)}{f.unit !== "1" ? `, ${f.unit}` : ""}</option>
          ))}
        </SelectBox>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label} htmlFor="fields-colormap">{t("Шкала")}</label>
          <SelectBox id="fields-colormap" variant="compact" value={colormap} onChange={(e) => setColormap(e.target.value as ColormapId)}>
            {COLORMAPS.map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
          </SelectBox>
        </div>
        <div>
          <label className={label} htmlFor="fields-bands">{t("Переход")}</label>
          <SelectBox id="fields-bands" variant="compact" value={bands} onChange={(e) => setBands(Number(e.target.value))}>
            {BANDS.map((b) => <option key={b.v} value={b.v}>{t(b.label)}</option>)}
          </SelectBox>
        </div>
        <div>
          <label className={label} htmlFor="fields-unit">{t("Единица")}</label>
          <SelectBox id="fields-unit" variant="compact" value={unit} disabled={units.length < 2} onChange={(e) => { setUnit(e.target.value); setAuto(true); }}>
            {units.map((x) => <option key={x} value={x}>{x === "1" ? t("безразм.") : x}</option>)}
          </SelectBox>
        </div>
        <div>
          <label className={label} htmlFor="fields-range">{t("Диапазон")}</label>
          <SelectBox
            id="fields-range"
            variant="compact"
            value={auto ? "auto" : "manual"}
            onChange={(e) => {
              const isAuto = e.target.value === "auto";
              setAuto(isAuto);
              if (!isAuto) setManual({ min: fmtValue(autoRange.min).replace(/\s/g, ""), max: fmtValue(autoRange.max).replace(/\s/g, "") });
            }}
          >
            <option value="auto">{t("Авто")}</option>
            <option value="manual">{t("Вручную")}</option>
          </SelectBox>
        </div>
      </div>

      {!auto && (
        <div className="grid grid-cols-2 gap-3">
          {(["min", "max"] as const).map((k) => (
            <label key={k} className="block">
              <span className={label}>{k === "min" ? t("От") : t("До")}{u ? `, ${u}` : ""}</span>
              <input
                inputMode="decimal"
                value={manual[k]}
                onChange={(e) => setManual((m) => ({ ...m, [k]: e.target.value }))}
                aria-invalid={!manualOk}
                className="h-9 w-full rounded-xl bg-card px-3 text-base tabular-nums ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-accent aria-[invalid=true]:ring-danger/70 sm:text-sm"
              />
            </label>
          ))}
          {!manualOk && <p className="col-span-2 text-xs text-danger-strong">{t("Нижняя граница должна быть меньше верхней")}</p>}
        </div>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-xl bg-panel px-3 py-2.5 text-[13px]" data-testid="fields-stats">
        <dt className="flex items-center gap-1.5 text-muted"><span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />{t("Мин.")}</dt>
        <dd className="tabular-nums">
          <b className="font-medium">{fmtValue(stats.min)} {u}</b>
          {minAt && <span className="block text-xs text-muted">X {fmtMm(minAt.x)} · Y {fmtMm(minAt.y)} · Z {fmtMm(minAt.z)} {t("мм")}</span>}
        </dd>
        <dt className="flex items-center gap-1.5 text-muted"><span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />{t("Макс.")}</dt>
        <dd className="tabular-nums">
          <b className="font-medium">{fmtValue(stats.max)} {u}</b>
          {maxAt && <span className="block text-xs text-muted">X {fmtMm(maxAt.x)} · Y {fmtMm(maxAt.y)} · Z {fmtMm(maxAt.z)} {t("мм")}</span>}
        </dd>
        {limit !== undefined && (
          <>
            <dt className="text-muted">{t("Допускаемое")}</dt>
            <dd className="tabular-nums">
              {fmtValue(limit)} {u}
              {reserve !== undefined && (
                <span className={`block text-xs ${reserve < 1 ? "font-medium text-danger-strong" : "text-muted"}`}>
                  {reserve < 1 ? t("Превышено: запас {k}", { k: fmtValue(reserve) }) : t("Запас {k}", { k: fmtValue(reserve) })}
                </span>
              )}
            </dd>
          </>
        )}
        <dt className="text-muted">{t("Под курсором")}</dt>
        <dd className="tabular-nums" data-testid="fields-probe">{probe ? `${fmtValue(probe.value)} ${u}` : t("наведите на модель")}</dd>
      </dl>

      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input type="checkbox" checked={markers} onChange={(e) => setMarkers(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
        <MapPin className="h-4 w-4 text-muted" strokeWidth={1.8} />
        {t("Показать точки мин. и макс. на модели")}
      </label>

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label={t("Загрузить поля (JSON)")} data-testid="fields-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
        <button type="button" onClick={() => fileRef.current?.click()} className="flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-[13px] font-medium ring-1 ring-line hover:bg-panel-3">
          <FileUp className="h-4 w-4" strokeWidth={1.8} />
          {t("Загрузить поля (JSON)")}
        </button>
        {!isTest && (
          <button type="button" onClick={loadTest} className="flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-[13px] font-medium ring-1 ring-line hover:bg-panel-3">
            <FlaskConical className="h-4 w-4" strokeWidth={1.8} />
            {t("Тестовые данные")}
          </button>
        )}
        <p className="w-full text-xs text-muted">{t("Формат zapusk.fields/1: значения по углам, треугольникам или узлам расчётной сетки.")}</p>
      </div>
      {error && <p role="alert" data-testid="fields-error" className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">{error}</p>}

      <FieldLegend
        overlay={viewer.overlay}
        name={t(field.name)}
        unit={unit}
        min={range.min}
        max={range.max}
        colormap={colormap}
        bands={bands}
        limit={limit}
        dataMin={stats.min}
        dataMax={stats.max}
        missing={stats.missing}
        testData={isTest}
      />
      {probe &&
        createPortal(
          <span
            ref={tipRef}
            data-testid="fields-probe-tip"
            className="pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-xs font-medium tabular-nums text-surface shadow"
          >
            {fmtValue(probe.value)} {u}
          </span>,
          viewer.overlay,
        )}
    </div>
  );
}
