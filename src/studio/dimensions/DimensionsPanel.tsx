import { useCallback, useEffect, useMemo, useState } from "react";
import { requireAuth } from "../../auth/guard";
import { AlertTriangle, Check, Loader2, Pencil, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { getLocale, t } from "../../i18n/i18n";
import { useAccess } from "../../access/trial";
import { useStudioAccess } from "../access";
import type { StudioToolProps } from "../../viewer/studio/types";
import {
  DimensionsError, dimensionValue, fetchDimensions, parseNumber, patchDimension,
  type Dimension, type DimensionAction, type DimensionList, type DimensionStatus,
} from "./api";
import { drawDimensions } from "./overlay";

const STATUS_LABEL: Record<DimensionStatus, string> = { extracted: "Извлечено", confirmed: "Подтверждено", corrected: "Исправлено" };
const STATUS_CLASS: Record<DimensionStatus, string> = {
  extracted: "bg-accent-soft text-accent-text",
  confirmed: "bg-success-soft text-success",
  corrected: "bg-warning-soft text-warning",
};

const num = (value: number, digits = 2) =>
  value.toLocaleString(getLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const prefix = (d: Dimension) => (d.kind === "diameter" ? "Ø " : d.kind === "radius" ? "R " : "");
const unit = (d: Dimension) => (d.unit === "deg" ? "°" : ` ${t("мм")}`);

/** «Ø 24,00 мм» */
const formatValue = (d: Dimension, value = dimensionValue(d)) => `${prefix(d)}${num(value, d.unit === "deg" ? 1 : 2)}${unit(d)}`;

/** «±0,05» или «+0,05 / −0,02»; null, если допуск не задан */
function formatTolerance(d: Dimension): string | null {
  const plus = d.tol_plus_mm;
  const minus = d.tol_minus_mm;
  if (plus == null && minus == null) return null;
  if (plus != null && minus != null && plus === minus) return `±${num(plus)}`;
  return [plus != null ? `+${num(plus)}` : null, minus != null ? `−${num(minus)}` : null].filter(Boolean).join(" / ");
}

type Form = { value: string; plus: string; minus: string };
type Load = { state: "loading" } | { state: "error"; missing: boolean; code: string | null } | { state: "ready"; data: DimensionList };

const toField = (v: number | null) => (v == null ? "" : String(v).replace(".", getLocale().startsWith("ru") ? "," : "."));

/** T126: размеры и допуски техпаспорта 12.9 поверх модели — подтверждение и исправление */
export default function DimensionsPanel({ viewer, model }: StudioToolProps) {
  // T132: на FREE Студия только на просмотр — размеры видны, подтвердить и исправить нельзя
  const planLocked = useAccess().blocked("revise");
  const lightweight = useStudioAccess().lightweight;
  const readOnly = planLocked || lightweight;
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<Form>({ value: "", plus: "", minus: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const [showOnModel, setShowOnModel] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchDimensions(model.conversationId, model.version)
      .then((data) => alive && setLoad({ state: "ready", data }))
      .catch((e: unknown) => alive && setLoad({ state: "error", missing: e instanceof DimensionsError && e.status === 404, code: e instanceof DimensionsError ? e.code : null }));
    return () => { alive = false; };
  }, [model.conversationId, model.version, attempt]);

  const items = useMemo(() => (load.state === "ready" ? load.data.items : []), [load]);

  useEffect(() => {
    if (!showOnModel || items.length === 0) return;
    const shown = items.map((dim) => {
      const tol = formatTolerance(dim);
      return { dim, label: tol ? `${formatValue(dim)} ${tol}` : formatValue(dim) };
    });
    return drawDimensions(viewer, shown, selected, (id) => setSelected((cur) => (cur === id ? null : id)));
  }, [viewer, items, selected, showOnModel]);

  useEffect(() => {
    if (!selected) return;
    document.querySelector(`[data-dimension-row="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const apply = useCallback(async (dim: Dimension, body: DimensionAction) => {
    // T180: правка модели в Студии — только в аккаунте; панель и введённые значения остаются на месте
    if (!requireAuth("studio")) return;
    setBusy(dim.id);
    setRowError(null);
    try {
      const updated = await patchDimension(model.conversationId, model.version, dim.id, body);
      setLoad((cur) => cur.state === "ready"
        ? { state: "ready", data: { ...cur.data, items: cur.data.items.map((x) => (x.id === dim.id ? { ...x, ...updated } : x)) } }
        : cur);
      setEditing(null);
    } catch (e) {
      const text = e instanceof DimensionsError && e.status === 404 ? t("Размер не найден — обновите список")
        : e instanceof DimensionsError && e.status === 422 ? t("Проверьте числа: значение больше нуля, допуски не меньше нуля")
          : t("Не удалось сохранить. Попробуйте ещё раз.");
      setRowError({ id: dim.id, text });
    } finally {
      setBusy(null);
    }
  }, [model.conversationId, model.version]);

  const startEdit = (dim: Dimension) => {
    setEditing(dim.id);
    setSelected(dim.id);
    setRowError(null);
    setForm({ value: toField(dimensionValue(dim)), plus: toField(dim.tol_plus_mm), minus: toField(dim.tol_minus_mm) });
  };

  const value = parseNumber(form.value);
  const plus = parseNumber(form.plus);
  const minus = parseNumber(form.minus);
  const valueOk = value != null && Number.isFinite(value) && value > 0;
  const tolOk = (x: number | null) => x == null || (Number.isFinite(x) && x >= 0);
  const formOk = valueOk && tolOk(plus) && tolOk(minus);

  const save = (dim: Dimension) => {
    if (!formOk || value == null) return;
    const tolerances = { tol_plus: plus, tol_minus: minus };
    void apply(dim, Math.abs(value - dim.nominal_mm) < 1e-9 ? { action: "confirm", ...tolerances } : { action: "correct", value, ...tolerances });
  };

  if (load.state === "loading") {
    return <div className="flex justify-center py-6 text-muted"><Loader2 className="h-5 w-5 animate-spin" aria-label={t("Загрузка размеров")} /></div>;
  }
  if (load.state === "error") {
    return (
      <div className="space-y-3 text-sm" data-dimensions-panel>
        <p className="text-[13px] text-ink-2" role="status">
          {load.missing ? t("Для этой версии размеров техпаспорта нет.")
            : load.code === "timeout" ? t("Сервер долго не отвечает — размеры не загрузились.")
              : load.code === "network" ? t("Нет связи с сервером — размеры не загрузились.")
                : t("Не удалось загрузить размеры.")}
        </p>
        {!load.missing && (
          <button type="button" data-dimensions-retry onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}
            className="text-xs font-medium text-accent-text hover:underline">{t("Повторить")}</button>
        )}
      </div>
    );
  }

  const checked = items.filter((d) => d.status !== "extracted").length;
  const unanchored = items.filter((d) => !d.anchor).length;
  const inputCls = "w-full rounded-lg border border-line bg-card px-2 py-1 text-[13px] text-ink outline-none focus:border-accent";

  return (
    <div className="space-y-3 text-sm" data-dimensions-panel>
      {items.length === 0 ? (
        <p className="text-[13px] text-ink-2" role="status">{t("У этой версии нет чертежа — размеров техпаспорта нет.")}</p>
      ) : (
        <>
          <div className="rounded-xl bg-accent-soft px-3 py-2 text-[13px] text-accent-text">
            <p data-dimensions-summary>{t("Проверено {n} из {total}", { n: checked, total: items.length })}</p>
            {readOnly ? (
              <p className="mt-0.5 text-xs opacity-80" data-dimensions-readonly>
                {t("На тарифе FREE Студия открывается только для просмотра.")}{" "}
                <Link to="/account/plan" className="font-medium underline">{t("Правка размеров — на платном тарифе")}</Link>
              </p>
            ) : <p className="mt-0.5 text-xs opacity-80">{t("Проверьте значения из техпаспорта 12.9: подтвердите или исправьте, допуски — по чертежу.")}</p>}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
            <input type="checkbox" checked={showOnModel} onChange={(e) => setShowOnModel(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
            {t("Показывать размеры на модели")}
          </label>
          <ul className="space-y-2">
            {items.map((dim) => {
              const tol = formatTolerance(dim);
              const isEditing = editing === dim.id;
              const isBusy = busy === dim.id;
              return (
                <li key={dim.id} data-dimension-row={dim.id} data-status={dim.status}
                  className={`rounded-xl px-3 py-2 ${selected === dim.id ? "bg-panel-3 ring-1 ring-danger/50" : "bg-panel-2"}`}>
                  <button type="button" onClick={() => setSelected(selected === dim.id ? null : dim.id)} className="block w-full text-left">
                    <span className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-xs text-muted">{dim.name}</span>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CLASS[dim.status]}`}>{t(STATUS_LABEL[dim.status])}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium text-ink" data-dimension-value>{formatValue(dim)}</span>
                      <span className="text-xs text-ink-2" data-dimension-tolerance>{tol ?? t("допуск не задан")}</span>
                      {dim.status === "corrected" && (
                        <span className="text-xs text-muted line-through">{formatValue(dim, dim.nominal_mm)}</span>
                      )}
                    </span>
                  </button>
                  {dim.stale && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-warning" data-dimension-stale>
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t("Значение в модели изменилось после проверки — проверьте снова")}
                    </p>
                  )}
                  {!dim.anchor && <p className="mt-0.5 text-[11px] text-muted">{t("Без привязки к модели")}</p>}
                  {dim.updated_by && dim.updated_at && dim.status !== "extracted" && (
                    <p className="mt-0.5 text-[11px] text-muted">
                      {t("{who}, {when}", {
                        who: dim.updated_by.anonymous || !dim.updated_by.name ? t("Гость") : dim.updated_by.name,
                        when: new Date(dim.updated_at).toLocaleString(getLocale(), { dateStyle: "short", timeStyle: "short" }),
                      })}
                    </p>
                  )}

                  {isEditing ? (
                    <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); save(dim); }}>
                      <label className="block text-xs text-ink-2">
                        {t("Значение, {unit}", { unit: dim.unit === "deg" ? "°" : t("мм") })}
                        <input inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })}
                          aria-invalid={!valueOk} className={inputCls} />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block text-xs text-ink-2">
                          {t("Допуск +")}
                          <input inputMode="decimal" value={form.plus} onChange={(e) => setForm({ ...form, plus: e.target.value })}
                            aria-invalid={!tolOk(plus)} placeholder="0,05" className={inputCls} />
                        </label>
                        <label className="block text-xs text-ink-2">
                          {t("Допуск −")}
                          <input inputMode="decimal" value={form.minus} onChange={(e) => setForm({ ...form, minus: e.target.value })}
                            aria-invalid={!tolOk(minus)} placeholder="0,05" className={inputCls} />
                        </label>
                      </div>
                      {!formOk && <p className="text-xs text-danger">{t("Проверьте числа: значение больше нуля, допуски не меньше нуля")}</p>}
                      <div className="flex gap-2">
                        <button type="submit" disabled={!formOk || isBusy}
                          className="rounded-lg bg-accent-strong px-3 py-1 text-xs font-medium text-white hover:bg-accent-strong-hover disabled:opacity-50">
                          {t("Сохранить")}
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1 text-xs font-medium text-ink-2 hover:bg-panel-3">
                          {t("Отмена")}
                        </button>
                      </div>
                    </form>
                  ) : readOnly ? null : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(dim.status !== "confirmed" || dim.stale) && (
                        <button type="button" disabled={isBusy}
                          onClick={() => void apply(dim, { action: "confirm", tol_plus: dim.tol_plus_mm, tol_minus: dim.tol_minus_mm })}
                          aria-label={t("Подтвердить «{name}»", { name: dim.name })}
                          className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-xs font-medium text-ink ring-1 ring-line hover:bg-panel-3 disabled:opacity-50">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />{t("Подтвердить")}
                        </button>
                      )}
                      <button type="button" disabled={isBusy} onClick={() => startEdit(dim)}
                        aria-label={t("Исправить «{name}»", { name: dim.name })}
                        className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-xs font-medium text-ink ring-1 ring-line hover:bg-panel-3 disabled:opacity-50">
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />{t("Исправить")}
                      </button>
                      {dim.status !== "extracted" && (
                        <button type="button" disabled={isBusy} onClick={() => void apply(dim, { action: "reset" })}
                          aria-label={t("Сбросить «{name}»", { name: dim.name })}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-2 hover:bg-panel-3 disabled:opacity-50">
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{t("Сбросить")}
                        </button>
                      )}
                      {isBusy && <Loader2 className="h-4 w-4 animate-spin self-center text-muted" aria-hidden="true" />}
                    </div>
                  )}
                  {rowError?.id === dim.id && <p className="mt-1 text-xs text-danger" role="alert">{rowError.text}</p>}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted">
            {t("Размеры — в миллиметрах, углы — в градусах. Допуски вносятся вручную: чтения допусков из файла пока нет.")}
            {unanchored > 0 && <> {t("На модели показаны только размеры с привязкой ({n} из {total}).", { n: items.length - unanchored, total: items.length })}</>}
          </p>
        </>
      )}
    </div>
  );
}
