import { Ruler } from "lucide-react";
import type { StudioTool } from "../types";

// T119: расстояние, угол, радиус по трём точкам; привязка к вершинам и рёбрам
const measure: StudioTool = {
  id: "measure",
  label: "Измерения",
  icon: Ruler,
  order: 10,
  load: () => import("../measure/MeasurePanel"),
};

export default measure;
