/** Ленивый чанк с KaTeX: стили и шрифты KaTeX из своих assets, сама отрисовка — в katexCore.ts */
import "katex/dist/katex.min.css";
import "./math.css";

export { renderTex, type RenderResult } from "./katexCore";
