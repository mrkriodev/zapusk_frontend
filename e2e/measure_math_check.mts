// Проверка формул T119 без браузера: npx jiti e2e/measure_math_check.mts
import * as THREE from "three";
import { angleDeg, circleThrough, circlePoints, closestOnSegment } from "../src/viewer/studio/measure/measureMath.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const near = (a: number, b: number, eps = 1e-6) => { if (Math.abs(a - b) > eps) throw new Error(`${a} != ${b}`); };

near(angleDeg(v(1, 0, 0), v(0, 0, 0), v(0, 1, 0))!, 90);
near(angleDeg(v(1, 0, 0), v(0, 0, 0), v(1, 1, 0))!, 45);
if (angleDeg(v(0, 0, 0), v(0, 0, 0), v(1, 0, 0)) !== null) throw new Error("degenerate angle");

// Окружность R = 30 в наклонной плоскости со смещённым центром
const c0 = v(5, -7, 12), n = v(1, 2, 3).normalize();
const ring = circlePoints(c0, 30, n, 12);
const circle = circleThrough(ring[0], ring[3], ring[7])!;
near(circle.radius, 30, 1e-6); near(circle.center.distanceTo(c0), 0, 1e-6);
if (circleThrough(v(0, 0, 0), v(1, 1, 1), v(2, 2, 2)) !== null) throw new Error("collinear");

near(closestOnSegment(v(0.5, 3, 0), v(0, 0, 0), v(1, 0, 0)).distanceTo(v(0.5, 0, 0)), 0);
near(closestOnSegment(v(5, 3, 0), v(0, 0, 0), v(1, 0, 0)).distanceTo(v(1, 0, 0)), 0);
console.log("measureMath ok");
