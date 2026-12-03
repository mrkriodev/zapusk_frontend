import type { FieldSet } from "./format";

/**
 * Синтетические поля для проверки Студии. Это НЕ результат расчёта:
 * значения считаются по координатам модели (мм CAD), source.kind = "test".
 * cad — x, y, z углов треугольников подряд (3 × 3 × triangles чисел).
 */
export function makeTestFieldSet(cad: Float32Array, meta: { conversationId?: string; version?: number } = {}): FieldSet {
  const corners = cad.length / 3;
  const triangles = corners / 3;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners; i++)
    for (let k = 0; k < 3; k++) {
      const v = cad[i * 3 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const span = [0, 1, 2].map((k) => hi[k] - lo[k] || 1);
  const n = (i: number, k: number) => (cad[i * 3 + k] - lo[k]) / span[k]; // 0..1

  // 1) Температура по углам: нагрев снизу вверх (как от платформы SLM), °C
  const temp = new Float32Array(corners);
  for (let i = 0; i < corners; i++) temp[i] = 25 + 155 * n(i, 2) + 8 * Math.sin(n(i, 0) * Math.PI * 2) * Math.cos(n(i, 1) * Math.PI);

  // 2) Напряжения по Мизесу в «узлах»: прореженные углы, концентрация у основания, МПа
  const step = Math.max(1, Math.floor(corners / 4000));
  const nodes: number[] = [];
  const stress: number[] = [];
  for (let i = 0; i < corners; i += step) {
    const z = n(i, 2);
    const edge = Math.max(Math.abs(n(i, 0) - 0.5), Math.abs(n(i, 1) - 0.5)) * 2; // 0 в центре, 1 на краю
    nodes.push(cad[i * 3], cad[i * 3 + 1], cad[i * 3 + 2]);
    stress.push(Math.round((35 + 240 * (1 - z) ** 2 * (0.6 + 0.4 * edge) + 12 * Math.sin(z * 9)) * 10) / 10);
  }

  // 3) Перемещение по треугольникам (модуль), мм: консоль, заделка внизу
  const disp = new Float32Array(triangles);
  // 4) Перемещение по X со знаком, мм
  const ux = new Float32Array(corners);
  for (let t = 0; t < triangles; t++) {
    let z = 0, x = 0;
    for (let c = 0; c < 3; c++) {
      z += n(t * 3 + c, 2) / 3;
      x += n(t * 3 + c, 0) / 3;
    }
    disp[t] = 0.42 * z * z * (0.8 + 0.4 * x);
  }
  for (let i = 0; i < corners; i++) ux[i] = 0.15 * n(i, 2) ** 2 * Math.sin((n(i, 1) - 0.5) * Math.PI);

  return {
    format: "zapusk.fields/1",
    mesh: { conversation_id: meta.conversationId, version: meta.version, triangles },
    source: { kind: "test", solver: "ZAPUSK test generator", note: "Тестовые данные — не результат расчёта" },
    fields: [
      { id: "temperature", name: "Температура", quantity: "temperature", unit: "°C", location: "vertex", values: temp },
      {
        id: "von_mises",
        name: "Напряжения по Мизесу",
        quantity: "stress",
        unit: "MPa",
        location: "points",
        values: Float32Array.from(stress),
        points: Float32Array.from(nodes),
        limit: 230,
      },
      { id: "displacement", name: "Перемещение, модуль", quantity: "displacement", unit: "mm", location: "triangle", values: disp },
      { id: "ux", name: "Перемещение по X", quantity: "displacement", unit: "mm", location: "vertex", values: ux, signed: true, colormap: "diverging" },
    ],
  };
}
