import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Grid3x3, Loader2, RotateCcw } from "lucide-react";
import { buildScene, frameCamera, parseStl, readColors, type ModelInfo } from "../../../src/viewer/stlScene";
import { apiBlob } from "../api";

const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: n < 10 ? 2 : 1 });

/** 3D-просмотр STL: файл загружается с админ-токеном (Bearer) как blob. */
export default function StlPreview({ path, label, compact }: { path: string; label: string; compact?: boolean }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const ctl = useRef<{ reset: () => void; wire: (on: boolean) => void } | null>(null);
  const [state, setState] = useState<{ path: string; status: "ready" | "error"; info?: ModelInfo; message?: string } | null>(null);
  const [wire, setWire] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const status = state?.path === path ? state.status : "loading";

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let cleanup = () => {};
    apiBlob(path)
      .then(({ blob }) => blob.arrayBuffer())
      .then((buf) => {
        if (disposed) return;
        const { geometry, info } = parseStl(buf);
        const colors = readColors();
        const { scene, material } = buildScene(geometry, colors);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), new THREE.LineBasicMaterial({ color: colors.edges, transparent: true, opacity: 0.6 }));
        edges.visible = false;
        scene.add(edges);
        const grid = new THREE.GridHelper((geometry.boundingSphere?.radius || 1) * 4, 20, colors.grid, colors.grid);
        grid.position.y = -(info.size.z / 2) - 0.001;
        (grid.material as THREE.Material).transparent = true;
        (grid.material as THREE.Material).opacity = 0.5;
        scene.add(grid);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.domElement.className = "block h-full w-full touch-none outline-none";
        mount.appendChild(renderer.domElement);
        const camera = new THREE.PerspectiveCamera(35, 1);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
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
        let frame = 0;
        const loop = () => {
          frame = requestAnimationFrame(loop);
          controls.update();
          renderer.render(scene, camera);
        };
        loop();
        ctl.current = {
          reset,
          wire: (on) => {
            material.opacity = on ? 0.25 : 1;
            material.transparent = on;
            material.depthWrite = !on;
            edges.visible = on;
          },
        };
        setState({ path, status: "ready", info });
        cleanup = () => {
          cancelAnimationFrame(frame);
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
          ctl.current = null;
        };
      })
      .catch((e: unknown) => {
        if (!disposed) setState({ path, status: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [path, attempt]);

  useEffect(() => {
    if (status === "ready") ctl.current?.wire(wire);
  }, [wire, status]);

  const info = state?.path === path ? state.info : undefined;
  const tool = "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 transition-colors disabled:opacity-50";
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className={`relative bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ${compact ? "h-[280px] sm:h-[320px]" : "h-[340px] sm:h-[400px]"}`}>
        <div ref={mountRef} className="absolute inset-0" aria-label={label} />
        {status === "ready" && (
          <div className="absolute right-2 top-2 flex gap-1.5">
            <button type="button" className={`${tool} bg-card/90 text-ink ring-line hover:bg-panel-3`} onClick={() => ctl.current?.reset()}>
              <RotateCcw className="h-3.5 w-3.5" /> Исходный вид
            </button>
            <button type="button" aria-pressed={wire} className={`${tool} ${wire ? "bg-accent-soft text-accent-text ring-accent/40" : "bg-card/90 text-ink ring-line hover:bg-panel-3"}`} onClick={() => setWire((w) => !w)}>
              <Grid3x3 className="h-3.5 w-3.5" /> Каркас
            </button>
          </div>
        )}
        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="h-5 w-5 animate-spin" /> Загрузка модели…
          </div>
        )}
        {status === "error" && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-danger">
            Не удалось загрузить STL-файл{state?.message ? `: ${state.message}` : ""}
            <button type="button" onClick={() => { setState(null); setAttempt((n) => n + 1); }} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">
              Повторить
            </button>
          </div>
        )}
      </div>
      <div className="flex min-h-10 items-center border-t border-line bg-card px-3 py-2 text-xs text-muted">
        {info ? (
          <span>
            Габариты: <b className="font-medium text-ink">{fmt(info.size.x)} × {fmt(info.size.y)} × {fmt(info.size.z)} мм</b> · треугольников: <b className="font-medium text-ink">{info.triangles.toLocaleString("ru-RU")}</b>
          </span>
        ) : (
          <span>{status === "error" ? "Модель не загружена" : "\u00a0"}</span>
        )}
      </div>
    </div>
  );
}
