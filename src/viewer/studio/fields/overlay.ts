import * as THREE from "three";
import type { ViewerContext } from "../types";
import { colormapTexture, uFor, type ColormapId } from "./colormaps";

export type OverlayStyle = { min: number; max: number; colormap: ColormapId; bands: number };

/**
 * Раскраска модели полем: нормированное значение кладётся в координату u,
 * цвет берётся из текстуры шкалы. Материал и геометрия запоминаются и
 * полностью восстанавливаются в dispose(). clippingPlanes не трогаем.
 */
export class FieldOverlay {
  private saved: {
    map: THREE.Texture | null;
    color: THREE.Color;
    vertexColors: boolean;
    metalness: number;
    roughness: number;
    uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  };
  private uv: THREE.BufferAttribute;
  private tex: THREE.DataTexture | null = null;
  private texKey = "";
  private markers = new THREE.Group();
  private values: Float32Array | null = null;

  private viewer: ViewerContext;

  constructor(viewer: ViewerContext) {
    this.viewer = viewer;
    const m = viewer.mesh.material;
    const g = viewer.geometry;
    this.saved = {
      map: m.map,
      color: m.color.clone(),
      vertexColors: m.vertexColors,
      metalness: m.metalness,
      roughness: m.roughness,
      uv: g.getAttribute("uv") as THREE.BufferAttribute | undefined,
    };
    const n = g.getAttribute("position").count;
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.5), 2);
    g.setAttribute("uv", this.uv);
    this.markers.name = "studio-fields-markers";
    this.markers.renderOrder = 10;
    viewer.scene.add(this.markers);
  }

  setValues(values: Float32Array) {
    this.values = values;
  }

  apply(style: OverlayStyle) {
    const values = this.values;
    if (!values) return;
    const m = this.viewer.mesh.material;
    const key = `${style.colormap}:${style.bands}`;
    if (key !== this.texKey) {
      this.tex?.dispose();
      this.tex = colormapTexture(style.colormap, style.bands);
      this.texKey = key;
    }
    const span = style.max - style.min || 1;
    const arr = this.uv.array as Float32Array;
    for (let i = 0; i < values.length; i++) {
      arr[i * 2] = uFor((values[i] - style.min) / span);
      arr[i * 2 + 1] = 0.5;
    }
    this.uv.needsUpdate = true;
    m.map = this.tex;
    m.color.set(0xffffff);
    m.vertexColors = false;
    // матовая поверхность: блики не должны искажать цвет шкалы
    m.metalness = 0;
    m.roughness = 0.85;
    m.needsUpdate = true;
  }

  /** Маркеры мин/макс (углы с индексами minIndex/maxIndex) */
  setMarkers(points: { index: number; color: string }[], visible: boolean) {
    this.clearMarkers();
    if (!visible) return;
    const pos = this.viewer.geometry.getAttribute("position");
    const size = Math.max(this.viewer.info.size.x, this.viewer.info.size.y, this.viewer.info.size.z) || 1;
    const r = size * 0.012;
    for (const p of points) {
      if (p.index < 0) continue;
      const at = new THREE.Vector3().fromBufferAttribute(pos, p.index);
      this.viewer.mesh.localToWorld(at);
      const ring = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.5, 20, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }),
      );
      const dot = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12), new THREE.MeshBasicMaterial({ color: p.color, depthTest: false, depthWrite: false }));
      ring.position.copy(at);
      dot.position.copy(at);
      ring.renderOrder = 10;
      dot.renderOrder = 11;
      this.markers.add(ring, dot);
    }
  }

  private clearMarkers() {
    for (const o of [...this.markers.children]) {
      const mesh = o as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      this.markers.remove(o);
    }
  }

  dispose() {
    this.clearMarkers();
    this.viewer.scene.remove(this.markers);
    const m = this.viewer.mesh.material;
    const g = this.viewer.geometry;
    m.map = this.saved.map;
    m.color.copy(this.saved.color);
    m.vertexColors = this.saved.vertexColors;
    m.metalness = this.saved.metalness;
    m.roughness = this.saved.roughness;
    m.needsUpdate = true;
    if (this.saved.uv) g.setAttribute("uv", this.saved.uv);
    else g.deleteAttribute("uv");
    this.tex?.dispose();
    this.tex = null;
  }
}
