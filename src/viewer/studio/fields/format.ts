// Формат полей результатов поверх модели (T124): zapusk.fields/1.
// Описание для бэкенда и расчётчиков — drafts/studio/T124/format.md.

/** Где заданы значения поля */
export type FieldLocation =
  | "vertex" // по углам треугольников STL: 3 × triangles значений, порядок как в файле STL
  | "triangle" // по треугольникам STL: triangles значений
  | "points"; // по произвольным точкам (узлам МКЭ) с координатами в мм CAD; на модель — по ближайшей точке

export type FieldQuantity = "stress" | "temperature" | "displacement" | "strain" | "pressure" | "safety_factor" | "other";

export type FieldSourceKind = "fem" | "test" | "import";

export type FieldSource = {
  kind: FieldSourceKind;
  /** Решатель и версия, например «CalculiX 2.21» */
  solver?: string;
  /** Идентификатор расчёта (fem_run_id) */
  run_id?: string;
  created_at?: string;
  note?: string;
};

export type ResultField = {
  id: string;
  name: string;
  quantity: FieldQuantity;
  unit: string;
  location: FieldLocation;
  values: Float32Array;
  /** Только для location = "points": x, y, z подряд, мм CAD (Z вверх) */
  points?: Float32Array;
  /** Допускаемое значение (для напряжений — предел), рисуется отметкой на шкале */
  limit?: number;
  /** Знакопеременное поле: шкала симметрична относительно нуля */
  signed?: boolean;
  /** Подсказка по шкале: sequential (по умолчанию) или diverging */
  colormap?: "sequential" | "diverging" | "rainbow";
};

export type FieldSet = {
  format: "zapusk.fields/1";
  mesh: { conversation_id?: string; version?: number; triangles: number }; // triangles = 0 — неизвестно (только поля по точкам)
  source: FieldSource;
  fields: ResultField[];
};

/** Ошибка формата: key — русская строка для t(), params — подстановки */
export class FieldFormatError extends Error {
  readonly key: string;
  readonly params: Record<string, string | number>;
  constructor(key: string, params: Record<string, string | number> = {}) {
    super(key.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? "")));
    this.key = key;
    this.params = params;
  }
}

const QUANTITIES: FieldQuantity[] = ["stress", "temperature", "displacement", "strain", "pressure", "safety_factor", "other"];
const LOCATIONS: FieldLocation[] = ["vertex", "triangle", "points"];
const SOURCES: FieldSourceKind[] = ["fem", "test", "import"];

function decodeFloats(v: unknown, what: string): Float32Array {
  if (Array.isArray(v)) {
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const n = v[i];
      out[i] = n === null ? NaN : Number(n);
      if (n !== null && !Number.isFinite(out[i])) throw new FieldFormatError("{what}[{i}]: не число", { what, i });
    }
    return out;
  }
  if (typeof v === "string") {
    // base64 от little-endian float32
    let bin: string;
    try {
      bin = atob(v);
    } catch {
      throw new FieldFormatError("{what}: неверный base64", { what });
    }
    if (bin.length % 4) throw new FieldFormatError("{what}: длина base64 не кратна 4 байтам", { what });
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Float32Array(bytes.buffer);
  }
  throw new FieldFormatError("{what}: нужен массив чисел или base64", { what });
}

/** Разбор и проверка JSON формата zapusk.fields/1. triangles — число треугольников открытой модели. */
export function parseFieldSet(json: unknown, triangles: number): FieldSet {
  if (!json || typeof json !== "object") throw new FieldFormatError("Файл не является JSON-объектом");
  const o = json as Record<string, unknown>;
  if (o.format !== "zapusk.fields/1") throw new FieldFormatError("Поле format должно быть «zapusk.fields/1»");
  const mesh = (o.mesh ?? {}) as Record<string, unknown>;
  const rawList = Array.isArray(o.fields) ? (o.fields as Record<string, unknown>[]) : [];
  const onlyPoints = rawList.length > 0 && rawList.every((f) => f?.location === "points");
  // Для полей только по точкам число треугольников STL не нужно: mesh.triangles можно не указывать или указать 0
  const meshTriangles = mesh.triangles === undefined || mesh.triangles === null ? 0 : Number(mesh.triangles);
  if (!Number.isInteger(meshTriangles) || meshTriangles < 0 || (meshTriangles === 0 && !onlyPoints))
    throw new FieldFormatError("mesh.triangles: нужно целое число треугольников");
  // Общие точки для всех полей location = "points" (поле может задать свои)
  const sharedPoints = o.points === undefined ? undefined : decodeFloats(o.points, "points");
  const src = (o.source ?? {}) as Record<string, unknown>;
  const kind = src.kind as FieldSourceKind;
  if (!SOURCES.includes(kind)) throw new FieldFormatError("source.kind: fem, test или import");
  const list = o.fields;
  if (!Array.isArray(list) || !list.length) throw new FieldFormatError("fields: нужен непустой список полей");

  const fields: ResultField[] = list.map((raw, i) => {
    const f = (raw ?? {}) as Record<string, unknown>;
    const at = `fields[${i}]`;
    const location = f.location as FieldLocation;
    if (!LOCATIONS.includes(location)) throw new FieldFormatError("{at}.location: vertex, triangle или points", { at });
    const quantity = (QUANTITIES.includes(f.quantity as FieldQuantity) ? f.quantity : "other") as FieldQuantity;
    if (typeof f.name !== "string" || !f.name.trim()) throw new FieldFormatError("{at}.name: нужно название", { at });
    if (typeof f.unit !== "string") throw new FieldFormatError("{at}.unit: нужна единица («1» для безразмерных)", { at });
    const values = decodeFloats(f.values, `${at}.values`);
    let points: Float32Array | undefined;
    if (location === "vertex" && values.length !== triangles * 3)
      throw new FieldFormatError("{at}: для vertex нужно {n} значений (3 × треугольники), в файле {got}", { at, n: triangles * 3, got: values.length });
    if (location === "triangle" && values.length !== triangles)
      throw new FieldFormatError("{at}: для triangle нужно {n} значений, в файле {got}", { at, n: triangles, got: values.length });
    if (location === "points") {
      points = f.points === undefined && sharedPoints ? sharedPoints : decodeFloats(f.points, `${at}.points`);
      if (points.length !== values.length * 3) throw new FieldFormatError("{at}.points: нужно {n} координат (x, y, z на каждую точку)", { at, n: values.length * 3 });
    }
    const limit = f.limit === undefined || f.limit === null ? undefined : Number(f.limit);
    return {
      id: typeof f.id === "string" && f.id ? f.id : `field_${i}`,
      name: f.name.trim(),
      quantity,
      unit: f.unit,
      location,
      values,
      points,
      limit: Number.isFinite(limit) ? limit : undefined,
      signed: f.signed === true,
      colormap: f.colormap === "diverging" || f.colormap === "rainbow" ? f.colormap : f.colormap === "sequential" ? "sequential" : undefined,
    };
  });
  if (meshTriangles !== triangles && fields.some((f) => f.location !== "points"))
    throw new FieldFormatError("Поля построены для сетки из {mesh} треугольников, а у модели их {model}", { mesh: meshTriangles, model: triangles });

  return {
    format: "zapusk.fields/1",
    mesh: { conversation_id: typeof mesh.conversation_id === "string" ? mesh.conversation_id : undefined, version: Number(mesh.version) || undefined, triangles: meshTriangles },
    source: { kind, solver: str(src.solver), run_id: str(src.run_id), created_at: str(src.created_at), note: str(src.note) },
    fields,
  };
}

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

// ---------- Единицы ----------
// Пересчёт только внутри одной величины; для остальных единица показывается как в файле.
type Conv = { to: (v: number) => number };
const UNIT_GROUPS: Partial<Record<FieldQuantity, Record<string, { factor?: number; offset?: number }>>> = {
  // в базовую единицу группы: MPa, °C, mm
  stress: { MPa: { factor: 1 }, Pa: { factor: 1e-6 }, kPa: { factor: 1e-3 }, GPa: { factor: 1e3 }, psi: { factor: 0.006894757 } },
  pressure: { MPa: { factor: 1 }, Pa: { factor: 1e-6 }, kPa: { factor: 1e-3 }, bar: { factor: 0.1 }, psi: { factor: 0.006894757 } },
  displacement: { mm: { factor: 1 }, m: { factor: 1000 }, "µm": { factor: 1e-3 }, um: { factor: 1e-3 }, in: { factor: 25.4 } },
  temperature: { "°C": { factor: 1 }, C: { factor: 1 }, K: { factor: 1, offset: -273.15 }, "°F": { factor: 5 / 9, offset: -32 * (5 / 9) } },
};

/** Единицы, в которые можно пересчитать поле (первая — исходная) */
export function unitOptions(f: Pick<ResultField, "quantity" | "unit">): string[] {
  const g = UNIT_GROUPS[f.quantity];
  if (!g || !g[f.unit]) return [f.unit];
  const all = Object.keys(g).filter((u) => u !== "C" && u !== "um");
  return [f.unit, ...all.filter((u) => u !== f.unit)];
}

export function unitConverter(f: Pick<ResultField, "quantity" | "unit">, target: string): Conv {
  const g = UNIT_GROUPS[f.quantity];
  const a = g?.[f.unit];
  const b = g?.[target];
  if (!a || !b || f.unit === target) return { to: (v) => v };
  const fa = a.factor ?? 1, oa = a.offset ?? 0, fb = b.factor ?? 1, ob = b.offset ?? 0;
  return { to: (v) => (v * fa + oa - ob) / fb };
}

/** Короткая подпись единицы для легенды */
export const unitLabel = (u: string) => (u === "1" ? "" : u);
