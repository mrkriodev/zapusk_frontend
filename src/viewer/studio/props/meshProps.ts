import * as THREE from "three";

export type MeshProps = {
  /** Объём, мм³ (по модулю; знак — по ориентации граней) */
  volume: number;
  /** Грани вывернуты наружу внутрь: объём получился отрицательным */
  inverted: boolean;
  /** Площадь поверхности, мм² */
  area: number;
  /** Центр масс однородного тела (в системе координат вершин) */
  centroid: THREE.Vector3;
  triangles: number;
  /** Рёбра, у которых одна грань (дыры), и рёбра с тремя гранями и больше */
  boundaryEdges: number;
  nonManifoldEdges: number;
  /** Вырожденные треугольники (нулевая площадь) */
  degenerate: number;
  closed: boolean;
  /** Отрезки свободных рёбер (пары точек) — для подсветки */
  boundary: Float32Array;
};

/**
 * Свойства треугольной сетки (позиции по 9 чисел на треугольник).
 * Объём и центр масс — суммой тетраэдров с вершиной в начале координат; замкнутость — по рёбрам,
 * вершины склеиваются с допуском tol (мм).
 */
export function meshProps(positions: ArrayLike<number>, tol = 1e-4): MeshProps {
  let vol6 = 0;
  let area2 = 0;
  let degenerate = 0;
  const c = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const ids = new Map<string, number>();
  const coords: number[] = [];
  const vid = (x: number, y: number, z: number) => {
    const key = `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
      coords.push(x, y, z);
    }
    return id;
  };
  const edges = new Map<number, number>();
  const triangles = Math.floor(positions.length / 9);
  const triIds: number[] = new Array(3);
  for (let t = 0; t < triangles; t++) {
    const i = t * 9;
    a.set(positions[i], positions[i + 1], positions[i + 2]);
    b.set(positions[i + 3], positions[i + 4], positions[i + 5]);
    d.set(positions[i + 6], positions[i + 7], positions[i + 8]);
    const v = a.dot(cross.crossVectors(b, d));
    vol6 += v;
    c.x += v * (a.x + b.x + d.x);
    c.y += v * (a.y + b.y + d.y);
    c.z += v * (a.z + b.z + d.z);
    const tri = cross.crossVectors(e1.subVectors(b, a), e2.subVectors(d, a)).length();
    area2 += tri;
    triIds[0] = vid(a.x, a.y, a.z);
    triIds[1] = vid(b.x, b.y, b.z);
    triIds[2] = vid(d.x, d.y, d.z);
    if (tri < 1e-12) degenerate++;
    // Схлопнутый треугольник (совпавшие вершины) рёбер не даёт; вытянутый в линию — даёт, как и в сетке
    if (triIds[0] === triIds[1] || triIds[1] === triIds[2] || triIds[0] === triIds[2]) continue;
    for (let k = 0; k < 3; k++) {
      const p = triIds[k];
      const q = triIds[(k + 1) % 3];
      const key = p < q ? p * 0x4000000 + q : q * 0x4000000 + p;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  const boundary: number[] = [];
  edges.forEach((count, key) => {
    if (count === 1) {
      boundaryEdges++;
      const p = Math.floor(key / 0x4000000);
      const q = key - p * 0x4000000;
      boundary.push(coords[p * 3], coords[p * 3 + 1], coords[p * 3 + 2], coords[q * 3], coords[q * 3 + 1], coords[q * 3 + 2]);
    } else if (count > 2) nonManifoldEdges++;
  });
  const volume = vol6 / 6;
  const centroid = Math.abs(vol6) > 1e-12 ? c.divideScalar(4 * vol6) : new THREE.Vector3();
  return {
    volume: Math.abs(volume),
    inverted: volume < 0,
    area: area2 / 2,
    centroid,
    triangles,
    boundaryEdges,
    nonManifoldEdges,
    degenerate,
    closed: boundaryEdges === 0 && nonManifoldEdges === 0,
    boundary: new Float32Array(boundary),
  };
}
