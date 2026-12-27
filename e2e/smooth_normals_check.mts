// Сглаживание нормалей облегчённой сетки (src/viewer/smoothNormals.ts) в node: острые рёбра, плавный цилиндр,
// вершина, где сходятся тысячи граней (веер), не задерживает показ.
//   npx --yes jiti@2 e2e/smooth_normals_check.mts
import * as THREE from "three";
import { MAX_CORNERS_AT_POINT, smoothNormals } from "../src/viewer/smoothNormals";

type P = [number, number, number];
let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) { failed++; console.log("FAIL", name); } else console.log("ok", name); };

function geom(tris: P[][]) {
  const a = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => t.forEach((p, k) => a.set(p, i * 9 + k * 3)));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(a, 3));
  return g;
}
/** Веер из n граней вокруг вершины (0, 0, 10) */
function fan(n: number): P[][] {
  const rim = (i: number): P => [50 * Math.cos((2 * Math.PI * (i % n)) / n), 50 * Math.sin((2 * Math.PI * (i % n)) / n), 0];
  return Array.from({ length: n }, (_, i) => [[0, 0, 10], rim(i), rim(i + 1)]);
}
/** Боковая поверхность призмы из n граней */
function prism(n: number): P[][] {
  const at = (i: number, z: number): P => [40 * Math.cos((2 * Math.PI * (i % n)) / n), 40 * Math.sin((2 * Math.PI * (i % n)) / n), z];
  return Array.from({ length: n }, (_, i) => [[at(i, 0), at(i + 1, 0), at(i + 1, 80)], [at(i, 0), at(i + 1, 80), at(i, 80)]]).flat();
}
const normal = (g: THREE.BufferGeometry, corner: number) => new THREE.Vector3().fromBufferAttribute(g.getAttribute("normal"), corner);
const faceNormal = (t: P[]) => {
  const [a, b, c] = t.map((p) => new THREE.Vector3(...p));
  return new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).normalize();
};
const near = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b) < 1e-4;

// Цилиндр из 24 граней (15°) сглаживается: нормаль угла — между соседними гранями
{
  const tris = prism(24);
  const g = smoothNormals(geom(tris));
  check("цилиндр 24 грани: нормаль угла не равна нормали грани", !near(normal(g, 0), faceNormal(tris[0])));
}
// Куб (90°) остаётся острым
{
  const tris = prism(4);
  const g = smoothNormals(geom(tris));
  check("куб: нормали углов равны нормалям граней", tris.every((t, i) => [0, 1, 2].every((k) => near(normal(g, i * 3 + k), faceNormal(t)))));
}
// Веер на пределе ещё сглаживается в центре
{
  const tris = fan(MAX_CORNERS_AT_POINT);
  const g = smoothNormals(geom(tris));
  check(`веер ${MAX_CORNERS_AT_POINT} граней: центр сглажен`, !near(normal(g, 0), faceNormal(tris[0])));
}
// Веер 20 000 граней: центр не сглаживается, расчёт быстрый
{
  const tris = fan(20_000);
  const g = geom(tris);
  const t0 = performance.now();
  smoothNormals(g);
  const ms = performance.now() - t0;
  console.log(`веер 20 000 граней: ${ms.toFixed(0)} мс`);
  check("веер 20 000 граней: меньше 0,5 с", ms < 500);
  check("веер 20 000 граней: центр — нормаль грани", near(normal(g, 0), faceNormal(tris[0])));
}

if (failed) {
  console.log(`smooth_normals_check: FAIL ${failed}`);
  process.exit(1);
}
console.log("smooth_normals_check: ok");
