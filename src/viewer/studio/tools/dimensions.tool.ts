import { DraftingCompass } from "lucide-react";
import type { StudioTool } from "../types";

// Размеры и допуски техпаспорта 12.9 поверх модели (T126): код панели — src/studio/dimensions, ленивый чанк
export default {
  id: "dimensions",
  label: "Размеры и допуски",
  icon: DraftingCompass,
  order: 60,
  // Нужен разговор пользователя (API техпаспорта); в админке (StudioPreview без conversationId) вкладки нет
  available: (model) => Boolean(model.conversationId),
  load: () => import("../../../studio/dimensions/DimensionsPanel"),
} satisfies StudioTool;
