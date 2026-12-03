import { Scissors } from "lucide-react";
import type { StudioTool } from "../types";

// T120: сечение плоскостью X/Y/Z или произвольной, сдвиг ползунком, заливка среза и площадь сечения
const section: StudioTool = {
  id: "section",
  label: "Сечения",
  icon: Scissors,
  order: 20,
  load: () => import("../section/SectionPanel"),
};

export default section;
