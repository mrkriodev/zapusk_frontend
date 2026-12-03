import * as THREE from "three";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import type { ParsedModel } from "../viewer/useStlViewer";

// T122. Разбор 3MF (ZIP + 3D/3dmodel.model) в одну геометрию в той же системе, что parseStl:
// «Z вверх» CAD → «Y вверх» сцены, модель отцентрована. Модуль грузится отдельным чанком, только для 3MF.
export function parse3mf(data: ArrayBuffer): ParsedModel {
  const group = new ThreeMFLoader().parse(data);
  group.updateMatrixWorld(true);
  const parts: number[] = [];
  const v = new THREE.Vector3();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute("position");
    const index = g.getIndex();
    const n = index ? index.count : pos.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      parts.push(v.x, v.y, v.z);
    }
  });
  if (!parts.length) throw new Error("empty 3MF");
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(parts, 3));
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const s = box.getSize(new THREE.Vector3());
  return { geometry, info: { size: new THREE.Vector3(s.x, s.z, s.y), triangles: parts.length / 9, center } };
}
