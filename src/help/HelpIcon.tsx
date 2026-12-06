import { createElement } from "react";
import type { LucideProps } from "lucide-react";
import { helpIcon } from "./icons";

/** Значок статьи по имени из frontmatter (icon) */
export default function HelpIcon({ name, ...props }: { name: string } & LucideProps) {
  return createElement(helpIcon(name), props);
}
