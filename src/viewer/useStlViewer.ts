import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildScene, frameCamera, parseStl, readColors, type ModelInfo } from "./stlScene";
import type { ViewerContext } from "./studio/types";
import { useTheme } from "../theme/theme";

export type StlStatus = "loading" | "ready" | "error";
export type ParsedModel = { geometry: THREE.BufferGeometry; info: ModelInfo };
export type StlViewerOptions = {
  /** Разбор файла в геометрию (по умолчанию parseStl): та же система — «Y вверх», модель отцентрована */
  parse?: (data: ArrayBuffer) => ParsedModel | Promise<ParsedModel>;
  /** Своя сборка геометрии вместо загрузки одного файла (P3: сборка из сеток деталей); load тогда не вызывается */
  build?: () => Promise<ParsedModel>;
  /** Сцена готова: контекст для наложений и инструментов Студии */
  onReady?: (viewer: ViewerContext) => void;
};

/** Сцена просмотра STL в контейнере: вращение, масштаб, сдвиг, каркас. Общая для окна просмотра и карточки Моделплейса. */
export function useStlViewer(mountRef: RefObject<HTMLDivElement | null>, load: () => Promise<ArrayBuffer>, sourceKey: string, options: StlViewerOptions = {}) {
  const api = useRef<{ reset: () => void; wireframe: (on: boolean) => void } | null>(null);
  const [status, setStatus] = useState<StlStatus>("loading");
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [viewer, setViewer] = useState<ViewerContext | null>(null);
  const [wire, setWire] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const theme = useTheme();
  const loadRef = useRef(load);
  const optionsRef = useRef(options);
  useEffect(() => {
    loadRef.current = load;
    optionsRef.current = options;
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let cleanup = () => {};
    const { build, parse } = optionsRef.current;
    (build ? build() : loadRef.current().then((data) => (parse ?? parseStl)(data)))
      .then(({ geometry, info: modelInfo }) => {
        if (disposed) {
          geometry.dispose();
          return;
        }
        const colors = readColors();
        const { scene, mesh, material } = buildScene(geometry, colors);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), new THREE.LineBasicMaterial({ color: colors.edges, transparent: true, opacity: 0.55 }));
        edges.visible = false;
        scene.add(edges);
        const grid = new THREE.GridHelper((geometry.boundingSphere?.radius || 1) * 4, 20, colors.grid, colors.grid);
        grid.position.y = -(modelInfo.size.z / 2) - 0.001;
        (grid.material as THREE.Material).transparent = true;
        (grid.material as THREE.Material).opacity = 0.5;
        scene.add(grid);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.localClippingEnabled = true;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        mount.appendChild(renderer.domElement);
        renderer.domElement.className = "block h-full w-full touch-none outline-none";
        // Слой поверх холста для подписей и легенд инструментов
        const overlay = document.createElement("div");
        overlay.className = "pointer-events-none absolute inset-0 overflow-hidden";
        overlay.dataset.viewerOverlay = "";
        mount.appendChild(overlay);

        const camera = new THREE.PerspectiveCamera(35, 1);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.1;

        const resize = () => {
          const w = mount.clientWidth || 1;
          const h = mount.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        resize();
        const reset = () => {
          frameCamera(camera, geometry);
          controls.target.set(0, 0, 0);
          controls.update();
        };
        reset();
        const ro = new ResizeObserver(resize);
        ro.observe(mount);

        const frameCallbacks = new Set<() => void>();
        let frame = 0;
        const loop = () => {
          frame = requestAnimationFrame(loop);
          controls.update();
          frameCallbacks.forEach((callback) => callback());
          renderer.render(scene, camera);
        };
        loop();

        const center = modelInfo.center ?? new THREE.Vector3();
        const raycaster = new THREE.Raycaster();
        const ctx: ViewerContext = {
          scene, camera, renderer, controls, mesh, geometry, info: modelInfo, overlay,
          // parseStl: CAD (x, y, z) → сцена (x, z, −y), затем сдвиг на −center
          toCad: (p) => { const q = p.clone().add(center); return new THREE.Vector3(q.x, -q.z, q.y); },
          fromCad: (p) => new THREE.Vector3(p.x, p.z, -p.y).sub(center),
          pick: (clientX, clientY) => {
            const rect = renderer.domElement.getBoundingClientRect();
            const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
            raycaster.setFromCamera(ndc, camera);
            const hits = raycaster.intersectObject(mesh, false);
            const planes = material.clippingPlanes ?? [];
            return hits.find((hit) => planes.every((plane) => plane.distanceToPoint(hit.point) >= 0)) ?? null;
          },
          onFrame: (callback) => {
            frameCallbacks.add(callback);
            return () => frameCallbacks.delete(callback);
          },
          clipping: [],
          setClipping: (planes) => {
            ctx.clipping = planes;
            // Плоскости и для модели, и для рёбер каркаса
            for (const m of [material, edges.material as THREE.Material]) {
              m.clippingPlanes = planes.length ? planes : null;
              m.clipShadows = true;
              m.needsUpdate = true;
            }
          },
        };

        api.current = {
          reset,
          wireframe: (on) => {
            material.wireframe = false;
            material.opacity = on ? 0.25 : 1;
            material.transparent = on;
            material.depthWrite = !on;
            edges.visible = on;
          },
        };
        setInfo(modelInfo);
        setViewer(ctx);
        setStatus("ready");
        optionsRef.current.onReady?.(ctx);

        cleanup = () => {
          cancelAnimationFrame(frame);
          frameCallbacks.clear();
          ro.disconnect();
          controls.dispose();
          geometry.dispose();
          material.dispose();
          edges.geometry.dispose();
          (edges.material as THREE.Material).dispose();
          grid.geometry.dispose();
          (grid.material as THREE.Material).dispose();
          renderer.dispose();
          renderer.domElement.remove();
          overlay.remove();
          api.current = null;
          setViewer(null);
        };
      })
      .catch((error) => {
        console.error("Ошибка загрузки STL:", error);
        if (!disposed) setStatus("error");
      });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [mountRef, sourceKey, attempt, theme]);

  useEffect(() => {
    if (status === "ready") api.current?.wireframe(wire);
  }, [wire, status]);

  return {
    status,
    info,
    viewer,
    wire,
    setWire,
    reset: () => api.current?.reset(),
    retry: () => {
      setStatus("loading");
      setAttempt((n) => n + 1);
    },
  };
}
