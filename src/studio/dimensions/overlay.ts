import * as THREE from "three";
import type { ViewerContext } from "../../viewer/studio/types";
import type { Dimension } from "./api";

export const STATUS_COLOR = { extracted: 0x1a73e8, confirmed: 0x16a34a, corrected: 0xd97706 } as const;
const SELECTED = 0xdc2626;

export type DimensionLabel = { id: string; text: string };

/**
 * Размеры с привязкой поверх модели: размерная линия между точками anchor (CAD, мм) с засечками
 * и подпись в слое поверх холста. Возвращает функцию уборки.
 */
export function drawDimensions(
  viewer: ViewerContext,
  items: { dim: Dimension; label: string }[],
  selected: string | null,
  onPick: (id: string) => void,
): () => void {
  const size = viewer.geometry.boundingSphere?.radius ?? 50;
  const group = new THREE.Group();
  group.renderOrder = 998;
  const sphere = new THREE.SphereGeometry(size * 0.01, 12, 8);
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [sphere];
  const labels: { el: HTMLElement; at: THREE.Vector3 }[] = [];

  for (const { dim, label } of items) {
    if (!dim.anchor) continue;
    const color = dim.id === selected ? SELECTED : STATUS_COLOR[dim.status];
    const lineMat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
    const dotMat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
    materials.push(lineMat, dotMat);
    const a = viewer.fromCad(new THREE.Vector3(...dim.anchor.a));
    const b = viewer.fromCad(new THREE.Vector3(...dim.anchor.b));
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    geometries.push(geo);
    const line = new THREE.Line(geo, lineMat);
    line.renderOrder = 998;
    group.add(line);
    for (const p of [a, b]) {
      const dot = new THREE.Mesh(sphere, dotMat);
      dot.position.copy(p);
      dot.renderOrder = 998;
      group.add(dot);
    }
    const el = document.createElement("button");
    el.type = "button";
    el.dataset.dimensionLabel = dim.id;
    el.className = `pointer-events-auto absolute left-0 top-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium shadow-sm ring-1 ${
      dim.id === selected ? "bg-danger text-white ring-danger" : "bg-card/95 text-ink ring-line"
    }`;
    el.textContent = label;
    el.addEventListener("click", () => onPick(dim.id));
    viewer.overlay.appendChild(el);
    labels.push({ el, at: a.clone().lerp(b, 0.5) });
  }
  viewer.scene.add(group);

  const v = new THREE.Vector3();
  const place = () => {
    const w = viewer.overlay.clientWidth;
    const h = viewer.overlay.clientHeight;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const { el, at } of labels) {
      v.copy(at).project(viewer.camera);
      const visible = v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1;
      el.style.display = visible ? "" : "none";
      if (!visible) continue;
      const bw = el.offsetWidth;
      const bh = el.offsetHeight;
      const x = ((v.x + 1) / 2) * w - bw / 2;
      let y = ((1 - v.y) / 2) * h - bh * 1.4;
      for (let guard = 0; guard < labels.length; guard++) {
        const hit = placed.find((r) => x < r.x + r.w + 2 && x + bw + 2 > r.x && y < r.y + r.h + 2 && y + bh + 2 > r.y);
        if (!hit) break;
        y = hit.y - bh - 3;
      }
      placed.push({ x, y, w: bw, h: bh });
      el.style.transform = `translate(${x}px, ${y}px)`;
    }
  };
  place();
  const off = viewer.onFrame(place);
  return () => {
    off();
    labels.forEach(({ el }) => el.remove());
    viewer.scene.remove(group);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };
}
