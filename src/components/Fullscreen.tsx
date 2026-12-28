import { useRef, type ReactNode } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { t } from "../i18n/i18n";
import { useFullscreen } from "./fullscreenState";

export function FullscreenButton({ on, onClick, className = "" }: { on: boolean; onClick: () => void; className?: string }) {
  const label = on ? t("Выйти из полного экрана") : t("На весь экран");
  const Icon = on ? Minimize2 : Maximize2;
  return (
    <button type="button" data-fullscreen-toggle onClick={onClick} aria-label={label} title={label}
      className={`rounded-full p-1.5 text-ink-2 hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent ${className}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

/** Картинка с кнопкой «На весь экран» в углу. Кнопка появляется, когда картинка загружена; раскрытая — во весь экран
 *  без обрезки. tone="white" — картинки САПР: их сохраняют на белом. */
export function FullscreenImage({ children, className = "", tone = "card" }: { children: ReactNode; className?: string; tone?: "card" | "white" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { on, toggle } = useFullscreen(ref);
  return (
    <div ref={ref} data-fullscreen={on ? "on" : "off"}
      className={on
        ? `group/fs fixed inset-0 z-[90] flex h-full w-full items-center justify-center p-2 ${tone === "white" ? "bg-white" : "bg-card"} [&_img]:!h-full [&_img]:!max-h-none [&_img]:!w-full [&_img]:!max-w-none [&_img]:!rounded-none [&_img]:!object-contain [&_img]:!p-0 [&_img]:!ring-0`
        : `group/fs relative ${className}`}>
      {children}
      <span className="absolute right-2 top-2 hidden rounded-full bg-card/90 p-1 shadow ring-1 ring-line group-has-[img]/fs:flex">
        <FullscreenButton on={on} onClick={toggle} />
      </span>
    </div>
  );
}
