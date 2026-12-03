import { Thermometer } from "lucide-react";
import type { StudioTool } from "../types";

// Поля результатов поверх модели (T124): код панели — в ленивом чанке
export default {
  id: "fields",
  label: "Поля результатов",
  icon: Thermometer,
  order: 40,
  load: () => import("../fields/FieldsPanel"),
} satisfies StudioTool;
