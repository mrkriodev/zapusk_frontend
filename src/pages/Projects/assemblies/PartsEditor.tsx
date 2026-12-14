import { Copy, Plus, Trash2 } from "lucide-react";
import { copyDraft, MAX_PARTS, newDraft, partColor, POSE_KEYS, type PartDraft, type Pose } from "../../../projects/assembly";
import { field, secondary } from "../../../projects/styles";
import SelectBox from "../../../components/SelectBox";
import { t } from "../../../i18n/i18n";

type ObjectOption = { object_id: string; title: string | null };

const POSE_LABEL: Record<keyof Pose, string> = { x: "X", y: "Y", z: "Z", rx: "X", ry: "Y", rz: "Z" };
const small = `${field} h-10 px-2.5 text-sm tabular-nums sm:text-sm`;

function missingText(d: PartDraft) {
  return d.reason === "deleted" ? t("Диалог удалён — деталь уберётся из сборки при сохранении.") : t("Объект исключён из проекта. Деталь останется на месте и вернётся, когда объект снова включат.");
}

function Row({ d, index, objects, invalid, onChange, onRemove, onCopy }: {
  d: PartDraft; index: number; objects: ObjectOption[]; invalid: boolean;
  onChange: (next: PartDraft) => void; onRemove: () => void; onCopy: () => void;
}) {
  const missing = d.status === "missing";
  const id = (name: string) => `pe-${d.key}-${name}`;
  const known = objects.some((o) => o.object_id === d.objectId);
  const setPose = (k: keyof Pose, v: string) => onChange({ ...d, pose: { ...d.pose, [k]: v } });
  return (
    <li data-part-row={index} data-part={d.partId ?? ""} data-status={d.status} aria-invalid={invalid || undefined}
      className={`rounded-2xl bg-card p-3 ring-1 ${invalid ? "ring-danger/70" : "ring-line/70"}`}>
      <div className="flex items-center gap-2">
        <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: missing ? "var(--color-subtle)" : partColor(index) }}>{index + 1}</span>
        {missing ? (
          <p data-missing className="min-w-0 flex-1 text-sm font-medium text-ink-2">{t("Деталь недоступна")}</p>
        ) : (
          <div className="min-w-0 flex-1">
            <label htmlFor={id("obj")} className="sr-only">{t("Деталь {n}", { n: index + 1 })}</label>
            <SelectBox id={id("obj")} data-field="object" value={d.objectId ?? ""} onChange={(e) => onChange({ ...d, objectId: e.target.value, title: objects.find((o) => o.object_id === e.target.value)?.title ?? null, partId: e.target.value === d.objectId ? d.partId : undefined })}>
              <option value="" disabled>{t("Выберите объект")}</option>
              {!known && d.objectId && <option value={d.objectId}>{d.title?.trim() || t("Без названия")}</option>}
              {objects.map((o) => <option key={o.object_id} value={o.object_id}>{o.title?.trim() || t("Без названия")}</option>)}
            </SelectBox>
          </div>
        )}
        {!missing && <button type="button" data-action="copy-part" onClick={onCopy} aria-label={t("Копия детали {n}", { n: index + 1 })} title={t("Копия детали: тот же объект в другом положении")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink"><Copy className="h-4 w-4" /></button>}
        <button type="button" data-action="remove-part" onClick={onRemove} aria-label={t("Убрать деталь {n}", { n: index + 1 })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="h-4 w-4" /></button>
      </div>
      {missing && <p className="mt-1.5 text-xs text-muted">{missingText(d)}</p>}
      {!missing && (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-[repeat(2,minmax(0,7rem))_1fr]">
          <div>
            <label htmlFor={id("qty")} className="mb-1 block text-xs text-muted">{t("Количество")}</label>
            <input id={id("qty")} data-field="quantity" type="number" min={1} max={1000} step={1} inputMode="numeric" value={d.quantity} onChange={(e) => onChange({ ...d, quantity: e.target.value })} className={small} />
          </div>
          <div>
            <label htmlFor={id("ver")} className="mb-1 block text-xs text-muted">{t("Версия CAD")}</label>
            <input id={id("ver")} data-field="version" type="number" min={1} step={1} inputMode="numeric" placeholder={t("последняя")} value={d.version} onChange={(e) => onChange({ ...d, version: e.target.value })} className={small} />
          </div>
          <span className="hidden sm:block" />
          <fieldset className="col-span-2 sm:col-span-3">
            <legend className="mb-1 text-xs text-muted">{t("Смещение, мм")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {POSE_KEYS.slice(0, 3).map((k) => (
                <label key={k} className="relative block">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted">{POSE_LABEL[k]}</span>
                  <input data-field={k} type="number" step="any" inputMode="decimal" value={d.pose[k]} aria-label={t("Смещение {axis}, мм", { axis: POSE_LABEL[k] })} onChange={(e) => setPose(k, e.target.value)} className={`${small} pl-7`} />
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="col-span-2 sm:col-span-3">
            <legend className="mb-1 text-xs text-muted">{t("Поворот, °")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {POSE_KEYS.slice(3).map((k) => (
                <label key={k} className="relative block">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted">{POSE_LABEL[k]}</span>
                  <input data-field={k} type="number" step="any" inputMode="decimal" value={d.pose[k]} aria-label={t("Поворот вокруг {axis}, °", { axis: POSE_LABEL[k] })} onChange={(e) => setPose(k, e.target.value)} className={`${small} pl-7`} />
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </li>
  );
}

/** P3: состав сборки — деталь, количество, версия, смещение XYZ (мм) и углы поворота (°) */
export default function PartsEditor({ parts, objects, invalidIndex, onChange }: { parts: PartDraft[]; objects: ObjectOption[]; invalidIndex: number | null; onChange: (parts: PartDraft[]) => void }) {
  const set = (i: number, next: PartDraft) => onChange(parts.map((p, j) => (j === i ? next : p)));
  const full = parts.length >= MAX_PARTS;
  return (
    <fieldset data-testid="assembly-parts-editor">
      <legend className="mb-1.5 block text-sm font-medium text-ink">{t("Детали")}</legend>
      <p className="mb-2 text-xs text-muted">{t("Деталь — объект этого проекта. Положение — смещение от начала координат сборки и поворот: сначала вокруг X, затем Y, затем Z.")}</p>
      {parts.length === 0 && <p data-testid="assembly-parts-empty" className="mb-2 rounded-xl bg-panel-2 px-3 py-2 text-sm text-ink-2">{t("Деталей пока нет. Добавьте первую.")}</p>}
      <ol className="space-y-2">
        {parts.map((d, i) => (
          <Row key={d.key} d={d} index={i} objects={objects} invalid={invalidIndex === i}
            onChange={(next) => set(i, next)}
            onRemove={() => onChange(parts.filter((_, j) => j !== i))}
            onCopy={() => onChange([...parts.slice(0, i + 1), copyDraft(d), ...parts.slice(i + 1)])} />
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" data-action="add-part" disabled={full || objects.length === 0} onClick={() => onChange([...parts, newDraft(objects.length === 1 ? objects[0].object_id : "", objects.length === 1 ? objects[0].title : null)])} className={secondary}>
          <Plus className="h-3.5 w-3.5" />{t("Добавить деталь")}
        </button>
        {objects.length === 0 && <span className="text-xs text-muted">{t("В проекте нет объектов Лаборатории — сначала добавьте объект.")}</span>}
        {full && <span className="text-xs text-muted">{t("В сборке не больше 200 деталей.")}</span>}
      </div>
    </fieldset>
  );
}
