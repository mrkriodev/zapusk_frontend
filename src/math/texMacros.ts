/** Макросы \newcommand / \def из текста беседы или фрагмента (ленивый чанк вместе с KaTeX). */
import { splitMath } from "./mathParse";

/* ---------- Макросы \newcommand / \def ---------- */

export type TexMacros = Record<string, string>;

/** Содержимое группы {…} начиная с позиции открывающей скобки */
function group(s: string, open: number): [string, number] | null {
  if (s[open] !== "{") return null;
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return [s.slice(open + 1, i), i + 1];
  }
  return null;
}

const skipSpaces = (s: string, i: number) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };

/**
 * Вынуть определения макросов из TeX: \newcommand{\a}[n]{…}, \renewcommand, \newcommand\a{…}, \def\a{…}, \def\a#1{…}.
 * Возвращает TeX без определений и найденные макросы (для опции macros KaTeX).
 */
export function extractMacros(tex: string): { tex: string; macros: TexMacros } {
  const macros: TexMacros = {};
  let out = "";
  let i = 0;
  const re = /\\(?:re)?newcommand\*?|\\def(?![a-zA-Z])/g;
  for (let m = re.exec(tex); m; m = re.exec(tex)) {
    let j = skipSpaces(tex, m.index + m[0].length);
    let name: string;
    if (tex[j] === "{") {
      const g = group(tex, j);
      if (!g) continue;
      name = g[0].trim();
      j = g[1];
    } else {
      const n = /^\\[a-zA-Z]+/.exec(tex.slice(j));
      if (!n) continue;
      name = n[0];
      j += n[0].length;
    }
    if (!/^\\[a-zA-Z]+$/.test(name)) continue;
    j = skipSpaces(tex, j);
    let params = 0;
    const count = /^\[(\d)\]/.exec(tex.slice(j));
    if (count) { params = Number(count[1]); j = skipSpaces(tex, j + count[0].length); }
    const hashes = /^(?:#\d)+/.exec(tex.slice(j)); // \def\a#1#2{…}
    if (hashes) { params = hashes[0].length / 2; j += hashes[0].length; }
    const body = group(tex, j);
    if (!body) continue;
    void params; // KaTeX сам считает #1…#9 в теле
    macros[name] = body[0];
    out += tex.slice(i, m.index);
    i = body[1];
    re.lastIndex = body[1];
  }
  out += tex.slice(i);
  return { tex: out, macros };
}

/** Макросы, определённые в тексте (беседа или фрагмент): ищем во всех формулах */
export function collectMacros(texts: readonly (string | null | undefined)[], into: TexMacros = {}): TexMacros {
  for (const text of texts) {
    if (!text || !/\\(?:re)?newcommand|\\def\\/.test(text)) continue;
    for (const seg of splitMath(text)) {
      if (seg.type === "math") Object.assign(into, extractMacros(seg.tex).macros);
    }
    // Определения бывают и вне разделителей (преамбула arXiv)
    Object.assign(into, extractMacros(text).macros);
  }
  return into;
}
