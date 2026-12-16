import { type ComponentType, type LazyExoticComponent } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import type { StudioTool, StudioToolProps } from "./types";

// Инструменты Студии: каждый файл tools/*.tool.ts экспортирует default StudioTool.
// Описания маленькие и грузятся вместе с окном просмотра; панели — своими чанками через tool.load().
const modules = import.meta.glob<{ default: StudioTool }>("./tools/*.tool.ts", { eager: true });

export const studioTools: StudioTool[] = Object.values(modules)
  .map((module) => module.default)
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

/** Ленивые панели по id инструмента (создаются один раз, вне рендера) */
export const studioPanels = new Map<string, LazyExoticComponent<ComponentType<StudioToolProps>>>(
  studioTools.map((tool) => [tool.id, lazyChunk(tool.load)]),
);
