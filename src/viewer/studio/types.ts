import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ModelInfo } from "../stlScene";

/**
 * Студия (ТЗ §8): точка расширения просмотрщика STL.
 *
 * Инструмент — вкладка на панели Студии в окне просмотра. Чтобы добавить инструмент, положите файл
 * `src/viewer/studio/tools/<id>.tool.ts` с `export default` объекта `StudioTool` — реестр (registry.ts)
 * подхватывает такие файлы сам, правка общих файлов не нужна. Панель инструмента — ленивый компонент (`load`).
 */

/** Сцена просмотрщика, доступная инструментам. Координаты сцены: «Y вверх», модель отцентрована; единицы — мм. */
export type ViewerContext = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** Модель: её geometry уже повёрнута и отцентрована; material — MeshStandardMaterial (DoubleSide) */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  geometry: THREE.BufferGeometry;
  info: ModelInfo;
  /** Слой поверх холста (position: absolute, inset 0, pointer-events: none) — для подписей, легенд, порталов */
  overlay: HTMLElement;
  /** Точка сцены → координаты CAD исходного файла (мм, Z вверх) и обратно */
  toCad: (scene: THREE.Vector3) => THREE.Vector3;
  fromCad: (cad: THREE.Vector3) => THREE.Vector3;
  /** Луч из точки экрана (clientX/Y) в модель: ближайшее пересечение или null */
  pick: (clientX: number, clientY: number) => THREE.Intersection | null;
  /** Вызов на каждом кадре (до отрисовки); возвращает отписку */
  onFrame: (callback: () => void) => () => void;
  /** Плоскости отсечения для материала модели (сечения T120); инструменты не должны их затирать */
  clipping: THREE.Plane[];
  setClipping: (planes: THREE.Plane[]) => void;
};

export type StudioModel = { conversationId: string; version: number; title: string };

export type StudioToolProps = {
  viewer: ViewerContext;
  model: StudioModel;
  /** Закрыть инструмент (вернуться к обычному просмотру) */
  onClose: () => void;
};

export type StudioTool = {
  /** Уникальный id: measure, section, props, fields, compare … */
  id: string;
  /** Русская строка для t(); переводы en/zh — в словаре инструмента */
  label: string;
  icon: LucideIcon;
  /** Порядок на панели (меньше — левее): измерения 10, сечения 20, свойства 30, поля 40, сравнение 50 */
  order: number;
  /** Показывать ли вкладку для этой модели (по умолчанию — да) */
  available?: (model: StudioModel) => boolean;
  /** Ленивая панель инструмента; объекты, добавленные в сцену, убирает сама при размонтировании */
  load: () => Promise<{ default: ComponentType<StudioToolProps> }>;
};
