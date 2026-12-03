import * as THREE from "three";

export type DiffValue = string | number | boolean | null | undefined;
export type DiffRow = {
  path: string;
  group: "params" | "physics";
  a: DiffValue;
  b: DiffValue;
  changed: boolean;
  /** b − a для чисел */
  delta?: number;
  /** (b − a) / |a| · 100 для чисел, если a ≠ 0 */
  pct?: number;
};

/** Плоский список листьев объекта: «injector.type» → значение; массивы и объекты внутри массивов — одной строкой JSON */
export function flatten(value: unknown, prefix = ""): [string, DiffValue][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]): [string, DiffValue][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (item && typeof item === "object" && !Array.isArray(item)) return flatten(item, path);
    if (Array.isArray(item)) return [[path, JSON.stringify(item)]];
    return [[path, item as DiffValue]];
  });
}

const same = (a: DiffValue, b: DiffValue) =>
  typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : (a ?? null) === (b ?? null);

/** Сравнение параметров двух версий: изменённые — первыми, далее по порядку ключей в новой версии */
export function diffRows(a: { params?: unknown; physics?: unknown }, b: { params?: unknown; physics?: unknown }): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const group of ["params", "physics"] as const) {
    const fa = new Map(flatten(a[group]));
    const fb = new Map(flatten(b[group]));
    const keys = [...fb.keys(), ...[...fa.keys()].filter((k) => !fb.has(k))];
    for (const path of keys) {
      const va = fa.get(path), vb = fb.get(path);
      const row: DiffRow = { path, group, a: va, b: vb, changed: !same(va, vb) };
      if (typeof va === "number" && typeof vb === "number") {
        row.delta = vb - va;
        if (va !== 0) row.pct = ((vb - va) / Math.abs(va)) * 100;
      }
      rows.push(row);
    }
  }
  return rows.sort((x, y) => Number(y.changed) - Number(x.changed));
}

export type MeshStats = { x: number; y: number; z: number; volume: number; area: number; triangles: number };

/** Габариты (мм CAD), объём (мм³, для замкнутой поверхности) и площадь (мм²) */
export function meshStats(geometry: THREE.BufferGeometry, size: THREE.Vector3): MeshStats {
  const pos = geometry.getAttribute("position");
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let volume = 0, area = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    volume += a.dot(ab.copy(b).cross(c)) / 6;
    area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  return { x: size.x, y: size.y, z: size.z, volume: Math.abs(volume), area, triangles: pos.count / 3 };
}
