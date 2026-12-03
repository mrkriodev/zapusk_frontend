import { Scale } from "lucide-react";
import type { StudioTool } from "../types";

// T121: объём, площадь, центр масс, масса по материалу, замкнутость сетки
const props: StudioTool = {
  id: "props",
  label: "Свойства",
  icon: Scale,
  order: 30,
  load: () => import("../props/PropsPanel"),
};

export default props;
