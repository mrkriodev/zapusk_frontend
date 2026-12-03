import * as THREE from "three";
import type { ViewerContext } from "../types";

export type CompareMode = "overlay" | "side";
export type CompareAlign = "cad" | "center";

/** Цвет второй версии: оранжевый — контрастен серому материалу модели и синей подсветке рёбер */
export const OTHER_COLOR = "#f08c00";

/**
 * Вторая версия модели в сцене просмотрщика. Наложение — полупрозрачная копия с контуром
 * в системе координат CAD (или по центрам); «рядом» — непрозрачная копия справа по оси X.
 * dispose() убирает объекты и возвращает камеру, цель вращения и материал текущей модели.
 */
export class CompareScene {
  private viewer: ViewerContext;
  private group = new THREE.Group();
  private mesh: THREE.Mesh;
  private edges: THREE.LineSegments;
  private ghostMat: THREE.MeshStandardMaterial;
  private solidMat: THREE.MeshStandardMaterial;
  private edgeMat: THREE.LineBasicMaterial;
  private saved: { camera: THREE.Vector3; target: THREE.Vector3; near: number; far: number; visible: boolean };
  /** Сдвиг второй модели в координатах сцены */
  readonly offset = new THREE.Vector3();
  private otherCenter: THREE.Vector3;
  private otherGeometry: THREE.BufferGeometry;

  constructor(viewer: ViewerContext, geometry: THREE.BufferGeometry, center: THREE.Vector3 | undefined) {
    this.viewer = viewer;
    this.otherGeometry = geometry;
    this.otherCenter = center ?? new THREE.Vector3();
    const c = viewer.camera;
    this.saved = { camera: c.position.clone(), target: viewer.controls.target.clone(), near: c.near, far: c.far, visible: viewer.mesh.visible };
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: OTHER_COLOR, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, metalness: 0, roughness: 0.8,
      clippingPlanes: viewer.clipping,
    });
    this.solidMat = new THREE.MeshStandardMaterial({ color: OTHER_COLOR, metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide, clippingPlanes: viewer.clipping });
    this.edgeMat = new THREE.LineBasicMaterial({ color: OTHER_COLOR, transparent: true, opacity: 0.9, clippingPlanes: viewer.clipping });
    this.mesh = new THREE.Mesh(geometry, this.ghostMat);
    this.mesh.renderOrder = 5;
    this.edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), this.edgeMat);
    this.edges.renderOrder = 6;
    this.group.name = "studio-compare";
    this.group.add(this.mesh, this.edges);
    viewer.scene.add(this.group);
  }

  /** Расположить вторую версию; возвращает центры обеих моделей в сцене (для подписей) */
  layout(mode: CompareMode, align: CompareAlign) {
    const main = this.viewer.geometry;
    main.computeBoundingBox();
    this.otherGeometry.computeBoundingBox();
    const mainBox = main.boundingBox!;
    const otherBox = this.otherGeometry.boundingBox!;
    if (mode === "side") {
      const gap = Math.max(mainBox.max.x - mainBox.min.x, otherBox.max.x - otherBox.min.x) * 0.25;
      this.offset.set(mainBox.max.x - otherBox.min.x + gap, mainBox.min.y - otherBox.min.y, 0);
      this.mesh.material = this.solidMat;
      this.edges.visible = false;
    } else {
      // Обе геометрии отцентрованы при разборе STL: вернуть исходные координаты CAD — сдвиг на разность центров
      const mainCenter = this.viewer.info.center ?? new THREE.Vector3();
      this.offset.copy(align === "cad" ? this.otherCenter.clone().sub(mainCenter) : new THREE.Vector3());
      this.mesh.material = this.ghostMat;
      this.edges.visible = true;
    }
    this.group.position.copy(this.offset);
    this.frame(mode);
  }

  /** Сечения (T120) могут заменить массив плоскостей — подхватываем на каждом кадре */
  syncClipping() {
    const planes = this.viewer.clipping;
    if (this.ghostMat.clippingPlanes !== planes) {
      for (const m of [this.ghostMat, this.solidMat, this.edgeMat]) m.clippingPlanes = planes;
    }
  }

  setVisible(main: boolean, other: boolean) {
    this.viewer.mesh.visible = main;
    this.group.visible = other;
  }

  /** Камера по объединённому габариту, направление взгляда сохраняется */
  private frame(mode: CompareMode) {
    const box = new THREE.Box3().copy(this.viewer.geometry.boundingBox!);
    box.union(this.otherGeometry.boundingBox!.clone().translate(this.offset));
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const cam = this.viewer.camera;
    const fov = (cam.fov * Math.PI) / 180;
    const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * cam.aspect));
    const distance = (sphere.radius * (mode === "side" ? 1.1 : 1.25)) / Math.sin(fit / 2);
    const dir = cam.position.clone().sub(this.viewer.controls.target).normalize();
    if (!Number.isFinite(dir.x) || dir.lengthSq() === 0) dir.set(1, 0.75, 1.15).normalize();
    this.viewer.controls.target.copy(sphere.center);
    cam.position.copy(sphere.center).addScaledVector(dir, distance);
    cam.near = Math.min(this.saved.near, distance / 100);
    cam.far = Math.max(this.saved.far, distance * 100);
    cam.updateProjectionMatrix();
    this.viewer.controls.update();
  }

  /** Центры верхних граней габаритов: для подписей «vN» */
  anchors(): { main: THREE.Vector3; other: THREE.Vector3 } {
    const mb = this.viewer.geometry.boundingBox!;
    const ob = this.otherGeometry.boundingBox!;
    return {
      main: new THREE.Vector3((mb.min.x + mb.max.x) / 2, mb.max.y, (mb.min.z + mb.max.z) / 2),
      other: new THREE.Vector3((ob.min.x + ob.max.x) / 2, ob.max.y, (ob.min.z + ob.max.z) / 2).add(this.offset),
    };
  }

  dispose() {
    this.viewer.scene.remove(this.group);
    this.edges.geometry.dispose();
    this.otherGeometry.dispose();
    this.ghostMat.dispose();
    this.solidMat.dispose();
    this.edgeMat.dispose();
    this.viewer.mesh.visible = this.saved.visible;
    const cam = this.viewer.camera;
    cam.position.copy(this.saved.camera);
    cam.near = this.saved.near;
    cam.far = this.saved.far;
    cam.updateProjectionMatrix();
    this.viewer.controls.target.copy(this.saved.target);
    this.viewer.controls.update();
  }
}
