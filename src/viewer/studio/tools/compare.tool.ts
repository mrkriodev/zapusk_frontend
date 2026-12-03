import { GitCompareArrows } from "lucide-react";
import type { StudioTool } from "../types";

// T125: сравнение двух версий CAD — наложение или рядом, разница габаритов и параметров
const compare: StudioTool = {
  id: "compare",
  label: "Сравнение версий",
  icon: GitCompareArrows,
  order: 50,
  load: () => import("../compare/ComparePanel"),
};

export default compare;
