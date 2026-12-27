import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

/** size — габариты в системе CAD (X, Y, Z), center — сдвиг (в координатах сцены), снятый при центровке. */
export type ModelInfo = { size: THREE.Vector3; triangles: number; center?: THREE.Vector3 };

const loader = new STLLoader();

/** Разбирает STL (двоичный или текстовый), центрирует и ставит «Z вверх» CAD в «Y вверх» сцены. */
export function parseStl(data: ArrayBuffer): { geometry: THREE.BufferGeometry; info: ModelInfo } {
  const geometry = loader.parse(data);
  if (!geometry.getAttribute("position")?.count) throw new Error("empty STL");
  return normalizeGeometry(geometry);
}

/** STL как есть, в координатах CAD (мм, Z вверх) — для сборки деталей по матрицам (P3) */
export const parseRawStl = (data: ArrayBuffer): THREE.BufferGeometry => loader.parse(data);

/** Геометрия в координатах CAD → сцена: «Z вверх» в «Y вверх», центровка, габариты и число треугольников */
export function normalizeGeometry(geometry: THREE.BufferGeometry): { geometry: THREE.BufferGeometry; info: ModelInfo } {
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  // Размеры в системе CAD: X, Y (глубина), Z (высота) — после поворота это x, z, y
  const s = box.getSize(new THREE.Vector3());
  return { geometry, info: { size: new THREE.Vector3(s.x, s.z, s.y), triangles: geometry.getAttribute("position").count / 3, center } };
}

export function readColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    background: v("--color-panel-2", dark ? "#252525" : "#f1f1f1"),
    model: dark ? "#c9ced6" : "#a9b0ba",
    edges: v("--color-accent", "#1493ff"),
    grid: v("--color-line-strong", "#d4d4d4"),
  };
}

export function buildScene(geometry: THREE.BufferGeometry, colors = readColors()) {
  const scene = new THREE.Scene();
  // P3: у сборки цвет у каждой детали свой — в атрибуте color вершин
  const vertexColors = !!geometry.getAttribute("color");
  const material = new THREE.MeshStandardMaterial({ color: vertexColors ? "#ffffff" : colors.model, vertexColors, metalness: 0.35, roughness: 0.45, flatShading: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(1, 1.4, 1.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(-1.2, 0.4, -1);
  scene.add(rim);
  return { scene, mesh, material };
}

/** Камера в изометрии так, чтобы модель целиком влезла в кадр. */
export function frameCamera(camera: THREE.PerspectiveCamera, geometry: THREE.BufferGeometry, margin = 1.25) {
  const radius = geometry.boundingSphere?.radius || 1;
  const fov = (camera.fov * Math.PI) / 180;
  const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect));
  const distance = (radius * margin) / Math.sin(fit / 2);
  const dir = new THREE.Vector3(1, 0.75, 1.15).normalize();
  camera.position.copy(dir.multiplyScalar(distance));
  camera.near = distance / 100;
  camera.far = distance * 100;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

// ---------- Миниатюры: один общий WebGL-контекст на все карточки ----------
let thumbRenderer: THREE.WebGLRenderer | null = null;

export function renderThumbnail(data: ArrayBuffer, width: number, height: number): Promise<Blob> {
  const { geometry } = parseStl(data);
  const colors = readColors();
  const { scene, material } = buildScene(geometry, colors);
  // Браузер мог отобрать WebGL-контекст (много контекстов, сон вкладки): потерянный пересоздаём, иначе картинка пустая
  if (thumbRenderer?.getContext().isContextLost()) {
    thumbRenderer.dispose();
    thumbRenderer = null;
  }
  if (!thumbRenderer) {
    thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  thumbRenderer.setPixelRatio(ratio);
  thumbRenderer.setSize(width, height, false);
  thumbRenderer.setClearColor(0x000000, 0);
  const camera = new THREE.PerspectiveCamera(30, width / height);
  frameCamera(camera, geometry, 1.1);
  thumbRenderer.render(scene, camera);
  const canvas = thumbRenderer.domElement;
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      geometry.dispose();
      material.dispose();
      if (blob) resolve(blob);
      else reject(new Error("thumbnail"));
    }, "image/png");
  });
}
