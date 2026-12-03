import * as THREE from "three";

export type MeasureMode = "distance" | "angle" | "radius";
export type SnapKind = "vertex" | "edge" | "surface";
export type MeasurePoint = { point: THREE.Vector3; snap: SnapKind };

/** Сколько точек нужно для измерения */
export const POINTS_NEEDED: Record<MeasureMode, number> = { distance: 2, angle: 3, radius: 3 };

/** Угол в вершине b между лучами b→a и b→c, градусы */
export function angleDeg(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): number | null {
  const u = a.clone().sub(b);
  const v = c.clone().sub(b);
  if (u.lengthSq() < 1e-12 || v.lengthSq() < 1e-12) return null;
  return THREE.MathUtils.radToDeg(u.angleTo(v));
}

/** Окружность через три точки: центр, радиус и нормаль; null, если точки на одной прямой */
export function circleThrough(p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3) {
  const a = p1.clone().sub(p3);
  const b = p2.clone().sub(p3);
  const axb = a.clone().cross(b);
  const d = axb.lengthSq();
  if (d < 1e-10 * Math.max(a.lengthSq() * b.lengthSq(), 1e-12)) return null;
  const term = b.clone().multiplyScalar(a.lengthSq()).sub(a.clone().multiplyScalar(b.lengthSq()));
  const center = p3.clone().add(term.cross(axb).divideScalar(2 * d));
  return { center, radius: center.distanceTo(p3), normal: axb.normalize() };
}

/** Ближайшая к p точка отрезка ab */
export function closestOnSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
  return new THREE.Line3(a, b).closestPointToPoint(p, true, new THREE.Vector3());
}

/** Точки окружности (замкнутая ломаная) для отрисовки */
export function circlePoints(center: THREE.Vector3, radius: number, normal: THREE.Vector3, segments = 96): THREE.Vector3[] {
  const u = new THREE.Vector3().crossVectors(normal, Math.abs(normal.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(normal, u);
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    out.push(center.clone().addScaledVector(u, Math.cos(t) * radius).addScaledVector(v, Math.sin(t) * radius));
  }
  return out;
}
