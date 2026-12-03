import { DraftingCompass } from "lucide-react";
import type { StudioTool } from "../types";

// Размеры и допуски техпаспорта 12.9 поверх модели (T126): код панели — src/studio/dimensions, ленивый чанк
export default {
  id: "dimensions",
  label: "Размеры и допуски",
  icon: DraftingCompass,
  order: 60,
  load: () => import("../../../studio/dimensions/DimensionsPanel"),
} satisfies StudioTool;
