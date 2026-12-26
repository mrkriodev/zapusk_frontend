import * as THREE from "three";

/** Рёбра острее порога остаются чёткими, мягче — сглаживаются (тот же порог у картинки карточки на сервере, CREASE_DEG) */
const CREASE_DEG = 30;
/** Сетки крупнее не сглаживаем: грани там мельче пикселя, а расчёт задержал бы показ */
const MAX_TRIANGLES = 100_000;
/** Вершину, где сходится больше граней (вершина конуса, центр веера), не сглаживаем: расчёт растёт как квадрат их числа */
export const MAX_CORNERS_AT_POINT = 256;

/**
 * Нормали углов для облегчённой сетки. В STL у треугольника одна нормаль, и крупные грани упрощённого
 * сопла видны как чешуя. Нормаль угла — сумма нормалей граней при этой вершине, отличающихся от своей
 * не больше порога, с весом по углу: длинные узкие грани не перетягивают свет. Координаты не меняются.
 */
export function smoothNormals(geometry: THREE.BufferGeometry, creaseDeg = CREASE_DEG): THREE.BufferGeometry {
  const position = geometry.getAttribute("position");
  const corners = position.count;
  if (geometry.index || corners / 3 > MAX_TRIANGLES) return geometry;
  const p = position.array;
  const face = new Float32Array(corners); // единичная нормаль грани, по три числа на грань
  const weight = new Float32Array(corners);
  const byPoint = new Map<string, number[]>();
  const [a, b, c, n, e1, e2] = Array.from({ length: 6 }, () => new THREE.Vector3());

  for (let i = 0; i < corners; i += 3) {
    const v = [a.fromArray(p, i * 3), b.fromArray(p, i * 3 + 3), c.fromArray(p, i * 3 + 6)];
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize().toArray(face, i);
    for (let k = 0; k < 3; k++) {
      const angle = e1.subVectors(v[(k + 1) % 3], v[k]).angleTo(e2.subVectors(v[(k + 2) % 3], v[k]));
      weight[i + k] = n.lengthSq() > 0 && Number.isFinite(angle) ? angle : 0;
      const key = `${v[k].x},${v[k].y},${v[k].z}`;
      const list = byPoint.get(key);
      if (list) list.push(i + k);
      else byPoint.set(key, [i + k]);
    }
  }

  const cos = Math.cos((creaseDeg * Math.PI) / 180);
  const out = new Float32Array(corners * 3);
  for (const list of byPoint.values()) {
    if (list.length > MAX_CORNERS_AT_POINT) {
      for (const own of list) out.set(face.subarray(own - (own % 3), own - (own % 3) + 3), own * 3);
      continue;
    }
    for (const own of list) {
      const f = own - (own % 3);
      n.set(0, 0, 0);
      for (const other of list) {
        const g = other - (other % 3);
        if (face[f] * face[g] + face[f + 1] * face[g + 1] + face[f + 2] * face[g + 2] < cos) continue;
        n.x += face[g] * weight[other];
        n.y += face[g + 1] * weight[other];
        n.z += face[g + 2] * weight[other];
      }
      if (n.lengthSq() === 0) n.fromArray(face, f);
      n.normalize().toArray(out, own * 3);
    }
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(out, 3));
  return geometry;
}
