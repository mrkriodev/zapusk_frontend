import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Download, Grid3x3, Loader2, RotateCcw, X } from "lucide-react";
import { fetchStl } from "./stlSource";
import { buildScene, frameCamera, parseStl, readColors, type ModelInfo } from "./stlScene";
import { getLocale, t } from "../i18n/i18n";
import { useTheme } from "../theme/theme";

export type StlViewerProps = {
  conversationId: string;
  version: number;
  title: string;
  onClose: () => void;
  onDownload?: () => void;
};

const fmt = (n: number) => n.toLocaleString(getLocale(), { maximumFractionDigits: n < 10 ? 2 : 1 });

/** Просмотр STL модели прямо на платформе: вращение, масштаб, сдвиг, каркас, размеры. */
export default function StlViewerModal({ conversationId, version, title, onClose, onDownload }: StlViewerProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ reset: () => void; wireframe: (on: boolean) => void } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [wire, setWire] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const theme = useTheme();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let cleanup = () => {};
    fetchStl(conversationId, version)
      .then((data) => {
        if (disposed) return;
        const { geometry, info: modelInfo } = parseStl(data);
        const colors = readColors();
        const { scene, material } = buildScene(geometry, colors);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), new THREE.LineBasicMaterial({ color: colors.edges, transparent: true, opacity: 0.55 }));
        edges.visible = false;
        scene.add(edges);
        const grid = new THREE.GridHelper((geometry.boundingSphere?.radius || 1) * 4, 20, colors.grid, colors.grid);
        grid.position.y = -(modelInfo.size.z / 2) - 0.001;
        (grid.material as THREE.Material).transparent = true;
        (grid.material as THREE.Material).opacity = 0.5;
        scene.add(grid);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        mount.appendChild(renderer.domElement);
        renderer.domElement.className = "block h-full w-full touch-none outline-none";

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

        let frame = 0;
        const loop = () => {
          frame = requestAnimationFrame(loop);
          controls.update();
          renderer.render(scene, camera);
        };
        loop();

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
        setStatus("ready");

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
          api.current = null;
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
  }, [conversationId, version, attempt, theme]);

  useEffect(() => {
    if (status === "ready") api.current?.wireframe(wire);
  }, [wire, status]);

  const toolBase = "flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ring-1 transition-colors disabled:opacity-50";
  const tool = `${toolBase} bg-card text-ink ring-line hover:bg-panel-3`;
  const toolOn = `${toolBase} bg-accent-soft text-accent ring-accent/40`;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-6">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="stl-viewer-title" className="relative flex h-full max-h-[860px] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.25)]">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 id="stl-viewer-title" className="truncate text-[15px] font-medium text-ink sm:text-base" title={title}>{title}</h2>
            <p className="text-xs text-muted">{t("STL · версия модели v{version}", { version })}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative min-h-0 flex-1 bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))]">
          <div ref={mountRef} className="absolute inset-0" aria-label={t("3D-просмотр модели «{title}»", { title })} />
          {status === "loading" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="h-6 w-6 animate-spin" />
              {t("Загрузка модели…")}
            </div>
          )}
          {status === "error" && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-danger">
              {t("Не удалось загрузить STL-файл.")}
              <button type="button" onClick={() => { setStatus("loading"); setAttempt((n) => n + 1); }} className="rounded-full bg-card px-4 py-1.5 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
            </div>
          )}
          {status === "ready" && (
            <p className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 rounded-full bg-card/80 px-3 py-1 text-xs text-muted sm:block">
              {t("Вращение — левая кнопка, сдвиг — правая, масштаб — колесо")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
          {info && (
            <dl className="mr-auto flex flex-wrap gap-x-5 gap-y-1 text-xs">
              <div><dt className="inline text-muted">{t("Габариты")}: </dt><dd className="inline font-medium text-ink">{fmt(info.size.x)} × {fmt(info.size.y)} × {fmt(info.size.z)} {t("мм")}</dd></div>
              <div><dt className="inline text-muted">{t("Треугольников")}: </dt><dd className="inline font-medium text-ink">{info.triangles.toLocaleString(getLocale())}</dd></div>
            </dl>
          )}
          {!info && <span className="mr-auto" />}
          <button type="button" className={tool} onClick={() => api.current?.reset()} disabled={status !== "ready"}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.8} />
            {t("Исходный вид")}
          </button>
          <button type="button" className={wire ? toolOn : tool} aria-pressed={wire} onClick={() => setWire((w) => !w)} disabled={status !== "ready"}>
            <Grid3x3 className="h-4 w-4" strokeWidth={1.8} />
            {t("Каркас")}
          </button>
          {onDownload && (
            <button type="button" onClick={onDownload} className="flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover">
              <Download className="h-4 w-4" />
              {t("Скачать STL")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
