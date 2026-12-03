import * as THREE from "three";

/** Нормаль по углам: наклон от оси Z и поворот вокруг Z (градусы), система CAD */
export function normalFromAngles(tiltDeg: number, turnDeg: number): THREE.Vector3 {
  const t = THREE.MathUtils.degToRad(tiltDeg);
  const p = THREE.MathUtils.degToRad(turnDeg);
  return new THREE.Vector3(Math.sin(t) * Math.cos(p), Math.sin(t) * Math.sin(p), Math.cos(t));
}

/** Диапазон проекций вершин на направление n */
export function extentAlong(positions: ArrayLike<number>, n: THREE.Vector3): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const d = positions[i] * n.x + positions[i + 1] * n.y + positions[i + 2] * n.z;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 0 };
}

export type Section = {
  /** Отрезки контура (пары точек подряд) */
  segments: THREE.Vector3[];
  /** Площадь сечения со знаком по ориентации граней: для замкнутой сетки — площадь материала, отверстия вычитаются */
  area: number;
  /** Габариты сечения в плоскости: min/max по осям u, v */
  bounds: THREE.Box2 | null;
};

/**
 * Сечение треугольной сетки плоскостью n·p = d (все в одной системе координат).
 * Каждый отрезок ориентируется так, что (b − a) × n смотрит наружу грани; тогда ½ Σ ((a × b) · n) — площадь сечения.
 */
export function sliceMesh(positions: ArrayLike<number>, n: THREE.Vector3, d: number, basis?: { u: THREE.Vector3; v: THREE.Vector3 }): Section {
  const segments: THREE.Vector3[] = [];
  let area2 = 0;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const dist = [0, 0, 0];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const box = new THREE.Box2();
  const { u, v } = basis ?? planeBasis(n);
  for (let i = 0; i + 8 < positions.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      p[k].set(positions[i + 3 * k], positions[i + 3 * k + 1], positions[i + 3 * k + 2]);
      dist[k] = p[k].dot(n) - d;
    }
    const cut: THREE.Vector3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = k;
      const b = (k + 1) % 3;
      const da = dist[a];
      const db = dist[b];
      if ((da < 0 && db >= 0) || (da >= 0 && db < 0)) {
        cut.push(p[a].clone().lerp(p[b], da / (da - db)));
      }
    }
    if (cut.length !== 2) continue;
    let [a, b] = cut;
    faceN.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
    dir.subVectors(b, a);
    if (tmp.crossVectors(dir, n).dot(faceN) < 0) [a, b] = [b, a];
    segments.push(a, b);
    area2 += tmp.crossVectors(a, b).dot(n);
    for (const q of [a, b]) box.expandByPoint(new THREE.Vector2(q.dot(u), q.dot(v)));
  }
  return { segments, area: area2 / 2, bounds: segments.length ? box : null };
}

/** Ортонормированный базис плоскости с нормалью n */
export function planeBasis(n: THREE.Vector3) {
  const u = new THREE.Vector3().crossVectors(n, Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  return { u, v };
}
