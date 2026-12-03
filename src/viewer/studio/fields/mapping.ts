import * as THREE from "three";
import type { ResultField } from "./format";

/** Координаты углов треугольников в мм CAD: x, y, z подряд (3 × 3 × triangles чисел) */
export function cadCorners(mesh: THREE.Mesh, toCad: (v: THREE.Vector3) => THREE.Vector3): Float32Array {
  const pos = mesh.geometry.getAttribute("position");
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  mesh.updateMatrixWorld();
  for (let i = 0; i < pos.count; i++) {
    const c = toCad(mesh.localToWorld(v.fromBufferAttribute(pos, i)));
    out[i * 3] = c.x;
    out[i * 3 + 1] = c.y;
    out[i * 3 + 2] = c.z;
  }
  return out;
}

/** Значения поля по углам треугольников модели (3 × triangles, порядок как в STL) */
export function cornerValues(field: ResultField, cad: Float32Array): Float32Array {
  const corners = cad.length / 3;
  if (field.location === "vertex") return field.values.length === corners ? field.values : field.values.slice(0, corners);
  if (field.location === "triangle") {
    const out = new Float32Array(corners);
    for (let i = 0; i < corners; i++) out[i] = field.values[Math.floor(i / 3)];
    return out;
  }
  const grid = new PointGrid(field.points!);
  const out = new Float32Array(corners);
  for (let i = 0; i < corners; i++) {
    const j = grid.nearest(cad[i * 3], cad[i * 3 + 1], cad[i * 3 + 2]);
    out[i] = j < 0 ? NaN : field.values[j];
  }
  return out;
}

/** Равномерная сетка для поиска ближайшей точки (узла МКЭ) */
export class PointGrid {
  private min = [0, 0, 0];
  private cell = 1;
  private dims = [1, 1, 1];
  private buckets = new Map<number, number[]>();

  private pts: Float32Array;

  constructor(pts: Float32Array) {
    this.pts = pts;
    const n = pts.length / 3;
    if (!n) return;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const x = pts[i * 3 + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    const span = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const maxSpan = Math.max(...span, 1e-9);
    // ~2 точки на ячейку
    const vol = Math.max(span[0], maxSpan * 1e-3) * Math.max(span[1], maxSpan * 1e-3) * Math.max(span[2], maxSpan * 1e-3);
    this.cell = Math.max(Math.cbrt((vol / n) * 2), maxSpan / 256);
    this.min = lo;
    this.dims = span.map((s) => Math.max(1, Math.ceil(s / this.cell) + 1));
    for (let i = 0; i < n; i++) {
      const key = this.key(this.idx(pts[i * 3], 0), this.idx(pts[i * 3 + 1], 1), this.idx(pts[i * 3 + 2], 2));
      const b = this.buckets.get(key);
      if (b) b.push(i);
      else this.buckets.set(key, [i]);
    }
  }

  private idx(x: number, k: number) {
    return Math.min(this.dims[k] - 1, Math.max(0, Math.floor((x - this.min[k]) / this.cell)));
  }
  private key(i: number, j: number, k: number) {
    return (i * this.dims[1] + j) * this.dims[2] + k;
  }

  /** Индекс ближайшей точки или -1, если точек нет */
  nearest(x: number, y: number, z: number): number {
    if (!this.buckets.size) return -1;
    const ci = this.idx(x, 0), cj = this.idx(y, 1), ck = this.idx(z, 2);
    let best = -1;
    let bestD = Infinity;
    const maxR = Math.max(...this.dims);
    for (let r = 0; r <= maxR; r++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (i < 0 || i >= this.dims[0]) continue;
        for (let j = cj - r; j <= cj + r; j++) {
          if (j < 0 || j >= this.dims[1]) continue;
          for (let k = ck - r; k <= ck + r; k++) {
            if (k < 0 || k >= this.dims[2]) continue;
            // только оболочка куба радиуса r
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue;
            const b = this.buckets.get(this.key(i, j, k));
            if (!b) continue;
            for (const p of b) {
              const dx = this.pts[p * 3] - x, dy = this.pts[p * 3 + 1] - y, dz = this.pts[p * 3 + 2] - z;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < bestD) {
                bestD = d;
                best = p;
              }
            }
          }
        }
      }
      // всё, что дальше оболочки r, не ближе r·cell от точки запроса
      if (best >= 0 && bestD <= (r * this.cell) ** 2) break;
    }
    return best;
  }
}

export type FieldStats = { min: number; max: number; minIndex: number; maxIndex: number; missing: number };

/** Мин/макс по углам (NaN пропускаются) */
export function fieldStats(values: Float32Array): FieldStats {
  let min = Infinity, max = -Infinity, minIndex = -1, maxIndex = -1, missing = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      missing++;
      continue;
    }
    if (v < min) {
      min = v;
      minIndex = i;
    }
    if (v > max) {
      max = v;
      maxIndex = i;
    }
  }
  if (minIndex < 0) return { min: 0, max: 0, minIndex, maxIndex, missing };
  return { min, max, minIndex, maxIndex, missing };
}

/** Значение в точке попадания луча — барицентрическая интерполяция по углам треугольника */
export function valueAt(hit: THREE.Intersection, geometry: THREE.BufferGeometry, values: Float32Array): number {
  if (hit.faceIndex == null) return NaN;
  const pos = geometry.getAttribute("position");
  const i0 = hit.faceIndex * 3;
  const a = new THREE.Vector3().fromBufferAttribute(pos, i0);
  const b = new THREE.Vector3().fromBufferAttribute(pos, i0 + 1);
  const c = new THREE.Vector3().fromBufferAttribute(pos, i0 + 2);
  const p = hit.object.worldToLocal(hit.point.clone());
  const w = new THREE.Vector3();
  THREE.Triangle.getBarycoord(p, a, b, c, w);
  const va = values[i0], vb = values[i0 + 1], vc = values[i0 + 2];
  if (![va, vb, vc].every(Number.isFinite)) return NaN;
  return va * w.x + vb * w.y + vc * w.z;
}
