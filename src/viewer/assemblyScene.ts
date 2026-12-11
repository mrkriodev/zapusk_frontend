import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { normalizeGeometry, parseRawStl } from "./stlScene";
import type { ParsedModel } from "./useStlViewer";

// P3: 3D-превью сборки. Берём манифест (GET …/assemblies/{aid}/preview), качаем облегчённые сетки деталей
// (mesh_url → …/cad/{version}/preview-mesh, ≤ 20 000 треугольников) и ставим каждую по её матрице 4×4.
// Деталь красится своим цветом (атрибут color вершин), без булевых операций — детали могут пересекаться.
// Сетки нигде не сохраняются и не скачиваются как файл: только в памяти для сцены.

export type ViewerPart = { partId: string; meshUrl: string; transform: number[]; color: string };

const MAX_PARALLEL = 4;

/** mesh_url приходит с префиксом /v1 — API_BASE_URL уже указывает на /v1 (или на прокси /api) */
export const meshHref = (meshUrl: string) => API_BASE_URL + meshUrl.replace(/^\/v1(?=\/)/, "");

async function fetchMesh(meshUrl: string): Promise<ArrayBuffer> {
  const res = await fetch(meshHref(meshUrl), { headers: await authHeaders() });
  if (!res.ok) throw new Error(`mesh ${res.status}`);
  return res.arrayBuffer();
}

/** Одна сетка на объект и версию, даже если деталь входит в сборку несколько раз */
async function fetchAll(urls: string[]): Promise<Map<string, ArrayBuffer | null>> {
  const out = new Map<string, ArrayBuffer | null>();
  const queue = [...new Set(urls)];
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      try {
        out.set(url, await fetchMesh(url));
      } catch {
        out.set(url, null);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, queue.length) }, worker));
  return out;
}

/** Склеивает детали в одну геометрию для общего просмотрщика; failed — детали, чья сетка не загрузилась */
export async function buildAssembly(parts: ViewerPart[], onFailed: (ids: string[]) => void): Promise<ParsedModel> {
  const meshes = await fetchAll(parts.map((p) => p.meshUrl));
  const pieces: THREE.BufferGeometry[] = [];
  const failed: string[] = [];
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (const part of parts) {
    const data = meshes.get(part.meshUrl);
    let geometry: THREE.BufferGeometry | null;
    try {
      geometry = data ? parseRawStl(data) : null;
    } catch {
      geometry = null;
    }
    const count = geometry?.getAttribute("position")?.count ?? 0;
    if (!geometry || !count) {
      failed.push(part.partId);
      continue;
    }
    // только положение: цветной STL и индексы сбили бы склейку, а нулевые нормали из файла дают чёрную деталь —
    // нормали считаем сами по граням
    for (const name of Object.keys(geometry.attributes)) if (name !== "position") geometry.deleteAttribute(name);
    if (geometry.index) geometry = geometry.toNonIndexed();
    geometry.computeVertexNormals();
    // матрица контракта — по строкам, как Matrix4.set
    matrix.set(...(part.transform as Parameters<THREE.Matrix4["set"]>));
    geometry.applyMatrix4(matrix);
    color.set(part.color);
    const rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.set([color.r, color.g, color.b], i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    pieces.push(geometry);
  }
  onFailed(failed);
  if (!pieces.length) throw new Error("no meshes");
  const merged = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, false);
  if (pieces.length > 1) pieces.forEach((g) => g.dispose());
  if (!merged) throw new Error("merge failed");
  return normalizeGeometry(merged);
}
