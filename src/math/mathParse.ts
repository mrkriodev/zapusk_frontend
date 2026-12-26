/**
 * Разбор текста ядра знаний на обычный текст, код и формулы LaTeX.
 * Чистые функции без зависимостей: живут в основном чанке, KaTeX подгружается отдельно и только когда формулы есть.
 *
 * Разделители: $…$, $$…$$, \(…\), \[…\] и окружения \begin{equation|align|…}…\end{…}.
 * Эвристика для $ как в remark-math/pandoc: после открывающего $ нет пробела, перед закрывающим нет пробела,
 * сразу за закрывающим не цифра — поэтому «$5», «5 $», «$5 и $10» остаются текстом. \$ — просто знак доллара.
 * Текст в `…` и ```…``` не трогаем. Текст без разделителей (OCR: «Twg», «Pc0.8») формулой не считаем.
 */

export type MathSegment =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "math"; tex: string; display: boolean; raw: string };

/** Окружения, которые сами по себе — выносная формула */
const ENVIRONMENTS = new Set([
  "equation", "equation*", "align", "align*", "aligned", "alignat", "alignat*", "gather", "gather*", "gathered",
  "multline", "multline*", "split", "eqnarray", "eqnarray*", "cases", "matrix", "pmatrix", "bmatrix", "vmatrix", "array",
]);

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= "0" && ch <= "9";

/** Экранирован ли символ в позиции i (нечётное число обратных косых перед ним) */
function escaped(s: string, i: number) {
  let n = 0;
  for (let j = i - 1; j >= 0 && s[j] === "\\"; j--) n++;
  return n % 2 === 1;
}

/** Найти неэкранированную подстроку needle начиная с from */
function findUnescaped(s: string, needle: string, from: number) {
  for (let i = s.indexOf(needle, from); i >= 0; i = s.indexOf(needle, i + 1)) {
    if (!escaped(s, i)) return i;
  }
  return -1;
}

/** Закрывающий $ строчной формулы, или -1 */
function closeInline(s: string, from: number) {
  for (let j = from; j < s.length; j++) {
    const ch = s[j];
    if (ch === "\n" && s[j + 1] === "\n") return -1; // формула не переходит через пустую строку
    if (ch !== "$" || escaped(s, j)) continue;
    if (s[j + 1] === "$") return -1; // «$a$$» — не наш случай
    // Неподходящий $ внутри (перед ним пробел или за ним цифра) — это не формула, а цена: «$5 и $10»
    if (isSpace(s[j - 1]) || isDigit(s[j + 1])) return -1;
    return j;
  }
  return -1;
}

/** Конец окружения \begin{env} с учётом вложенных одноимённых */
function closeEnvironment(s: string, env: string, from: number) {
  const begin = `\\begin{${env}}`;
  const end = `\\end{${env}}`;
  let depth = 1;
  let i = from;
  while (i < s.length) {
    const b = s.indexOf(begin, i);
    const e = s.indexOf(end, i);
    if (e < 0) return -1;
    if (b >= 0 && b < e) { depth++; i = b + begin.length; continue; }
    depth--;
    if (depth === 0) return e + end.length;
    i = e + end.length;
  }
  return -1;
}

export function splitMath(text: string): MathSegment[] {
  const out: MathSegment[] = [];
  let buf = "";
  const flush = () => { if (buf) { out.push({ type: "text", value: buf }); buf = ""; } };
  const math = (tex: string, display: boolean, raw: string) => { flush(); out.push({ type: "math", tex, display, raw }); };
  const s = text ?? "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    // Код: ```…``` и `…` — как есть
    if (ch === "`") {
      const fence = s.startsWith("```", i) ? "```" : "`";
      const end = s.indexOf(fence, i + fence.length);
      if (end >= 0) {
        flush();
        out.push({ type: "code", value: s.slice(i, end + fence.length) });
        i = end + fence.length;
        continue;
      }
      buf += s.slice(i, i + fence.length);
      i += fence.length;
      continue;
    }
    if (ch === "\\") {
      const next = s[i + 1];
      if (next === "$") { buf += "$"; i += 2; continue; } // \$ — знак доллара
      if (next === "(" || next === "[") {
        const close = next === "(" ? "\\)" : "\\]";
        const end = s.indexOf(close, i + 2);
        const tex = end >= 0 ? s.slice(i + 2, end) : "";
        if (end >= 0 && tex.trim()) { math(tex, next === "[", s.slice(i, end + 2)); i = end + 2; continue; }
      }
      if (s.startsWith("\\begin{", i)) {
        const m = /^\\begin\{([a-zA-Z]+\*?)\}/.exec(s.slice(i, i + 40));
        if (m && ENVIRONMENTS.has(m[1])) {
          const end = closeEnvironment(s, m[1], i + m[0].length);
          if (end > 0) { const raw = s.slice(i, end); math(raw, true, raw); i = end; continue; }
        }
      }
      // Прочие команды вне формулы — текст (обратная косая с соседним символом, чтобы не съесть \$ дальше)
      buf += ch + (next ?? "");
      i += next === undefined ? 1 : 2;
      continue;
    }
    if (ch === "$") {
      if (s[i + 1] === "$") {
        const end = findUnescaped(s, "$$", i + 2);
        const tex = end >= 0 ? s.slice(i + 2, end) : "";
        if (end >= 0 && tex.trim()) { math(tex, true, s.slice(i, end + 2)); i = end + 2; continue; }
        buf += "$$";
        i += 2;
        continue;
      }
      if (!isSpace(s[i + 1])) {
        const end = closeInline(s, i + 1);
        if (end > i + 1) { math(s.slice(i + 1, end), false, s.slice(i, end + 1)); i = end + 1; continue; }
      }
      buf += "$";
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

export const hasMath = (segments: MathSegment[]) => segments.some((seg) => seg.type === "math");

/** Текст для показа без KaTeX: «\$» вне формул и кода — знак доллара, формулы — исходником с разделителями */
export const plainText = (segments: MathSegment[]) => segments.map((seg) => (seg.type === "math" ? seg.raw : seg.value)).join("");
