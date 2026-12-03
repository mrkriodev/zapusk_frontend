/**
 * Отрисовка формулы KaTeX (без стилей — их подключает katexRender.ts; так же её проверяют юнит-тесты).
 * Шрифты и стили KaTeX собираются в свои assets (без CDN), eval не используется.
 */
import katex from "katex";
import { collectMacros, extractMacros, type TexMacros } from "./texMacros";
import { normalizeTex } from "./texNormalize";

/** html: "" — формула из одних определений макросов, показывать нечего */
export type RenderResult = { html: string } | { error: string };

const cache = new Map<string, RenderResult>();
const scopes = new Map<string, TexMacros>();

/** Макросы области (беседа, фрагмент): тексты, в которых они определены */
function scopeMacros(texts: readonly string[]): TexMacros {
  const key = texts.join("\u0000");
  let macros = scopes.get(key);
  if (!macros) {
    macros = collectMacros(texts);
    if (scopes.size > 200) scopes.clear();
    scopes.set(key, macros);
  }
  return macros;
}

export function renderTex(source: string, display: boolean, scope: readonly string[] = []): RenderResult {
  const macros = scopeMacros(scope);
  const { tex, macros: own } = extractMacros(source);
  const key = `${display ? "D" : "M"}\u0000${JSON.stringify(macros)}\u0000${JSON.stringify(own)}\u0000${tex}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let result: RenderResult;
  if (!tex.trim()) result = { html: "" };
  else {
    try {
      const html = katex.renderToString(normalizeTex(tex), {
        displayMode: display,
        throwOnError: true,
        trust: false,
        strict: "ignore",
        output: "htmlAndMathml",
        maxExpand: 1000,
        maxSize: 50,
        // Копия: KaTeX дописывает \def в macros — макросы не должны протекать между формулами и областями
        macros: { ...macros, ...own },
      });
      result = { html };
    } catch (e) {
      result = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  if (cache.size > 2000) cache.clear();
  cache.set(key, result);
  return result;
}
