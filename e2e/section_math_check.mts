// Проверка сечения T120 без браузера: npx jiti e2e/section_math_check.mts
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { extentAlong, normalFromAngles, sliceMesh } from "../src/viewer/studio/section/sectionMath.ts";

const near = (a: number, b: number, eps: number) => { if (Math.abs(a - b) > eps) throw new Error(`${a} != ${b} ± ${eps}`); };

// Куб 10 мм из BoxGeometry (наружные нормали)
const box = new THREE.BoxGeometry(10, 20, 30).toNonIndexed();
const pos = box.getAttribute("position").array;
near(sliceMesh(pos, new THREE.Vector3(0, 0, 1), 3, undefined).area, 200, 1e-6);
near(sliceMesh(pos, new THREE.Vector3(1, 0, 0), -2, undefined).area, 600, 1e-6);
near(sliceMesh(pos, new THREE.Vector3(0, 0, 1), 20, undefined).segments.length, 0, 0);
const e = extentAlong(pos, new THREE.Vector3(0, 0, 1)); near(e.min, -15, 1e-6); near(e.max, 15, 1e-6);
near(normalFromAngles(90, 90).y, 1, 1e-9);

// Камера из e2e (/tmp/test_chamber.stl): на высоте 30 мм кольцо R 30 / r 27 → π(30² − 27²) с поправкой на многогранник
const path = process.argv[2] ?? "/tmp/test_chamber.stl";
const buf = readFileSync(path);
const count = buf.readUInt32LE(80);
const tri = new Float32Array(count * 9);
for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) tri[i * 9 + k] = buf.readFloatLE(84 + 50 * i + 12 + 4 * k);
const ring = sliceMesh(tri, new THREE.Vector3(0, 0, 1), 30, undefined);
const expected = Math.PI * (30 * 30 - 27 * 27);
console.log("chamber z=30 area", ring.area.toFixed(2), "≈", expected.toFixed(2));
near(Math.abs(ring.area), expected, expected * 0.02);
console.log("sectionMath ok");
