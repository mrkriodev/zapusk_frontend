// Проверка свойств сетки T121 без браузера: npx jiti e2e/props_math_check.mts [/tmp/test_chamber.stl]
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { meshProps } from "../src/viewer/studio/props/meshProps.ts";

const near = (a: number, b: number, eps: number, what: string) => { if (Math.abs(a - b) > eps) throw new Error(`${what}: ${a} != ${b} ± ${eps}`); };

const box = new THREE.BoxGeometry(10, 20, 30).translate(5, 1, -2).toNonIndexed();
const pos = box.getAttribute("position").array as Float32Array;
const p = meshProps(pos);
near(p.volume, 6000, 1e-6, "box volume"); near(p.area, 2200, 1e-6, "box area");
near(p.centroid.x, 5, 1e-6, "cx"); near(p.centroid.y, 1, 1e-6, "cy"); near(p.centroid.z, -2, 1e-6, "cz");
if (!p.closed || p.inverted || p.boundaryEdges) throw new Error("box must be closed");

// Без одной грани (2 треугольника) — 4 свободных ребра
const open = meshProps(pos.slice(18));
if (open.closed || open.boundaryEdges !== 4) throw new Error(`open box: ${open.boundaryEdges}`);

// Вывернутые грани: тот же объём, признак inverted
const flipped = pos.slice();
for (let i = 0; i < flipped.length; i += 9) for (let k = 0; k < 3; k++) [flipped[i + 3 + k], flipped[i + 6 + k]] = [flipped[i + 6 + k], flipped[i + 3 + k]];
const f = meshProps(flipped);
near(f.volume, 6000, 1e-6, "flipped volume"); if (!f.inverted) throw new Error("inverted");

const path = process.argv[2] ?? "/tmp/test_chamber.stl";
const buf = readFileSync(path);
const n = buf.readUInt32LE(80);
const tri = new Float32Array(n * 9);
for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) tri[i * 9 + k] = buf.readFloatLE(84 + 50 * i + 12 + 4 * k);
const c = meshProps(tri);
console.log("chamber", { volume: c.volume.toFixed(1), area: c.area.toFixed(1), centroid: c.centroid.toArray().map((x) => x.toFixed(2)), closed: c.closed, boundary: c.boundaryEdges, nonManifold: c.nonManifoldEdges, inverted: c.inverted });
// Аналитический объём камеры (усечённые конусы стенки) — 86 792,8 мм³; многогранник чуть меньше
near(c.volume, 86792.8, 86792.8 * 0.01, "chamber volume");
if (!c.closed) throw new Error("chamber must be closed");
console.log("propsMath ok");
