/**
 * Нормализация TeX из корпуса перед KaTeX (ленивый чанк вместе с KaTeX).
 */

const SUPERSCRIPTS: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+", "ⁿ": "n" };
const SUBSCRIPTS: Record<string, string> = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9", "₋": "-", "₊": "+" };
// Только то, что KaTeX сам не понимает или понимает не так; остальной Unicode KaTeX рисует с strict: "ignore"
const SYMBOLS: [RegExp, string][] = [
  [/−/g, "-"],
  [/·/g, "\\cdot "],
  [/×/g, "\\times "],
  [/≈/g, "\\approx "],
  [/\u1E41|m\u0307/g, "\\dot{m}"],
  [/°/g, "^\\circ "],
];
const CYR = "\\u0400-\\u04FF";

/**
 * Привести TeX из корпуса к тому, что понимает KaTeX: Unicode-знаки, arXiv-команды, siunitx,
 * десятичная запятая, кириллица в индексах, неэкранированный %.
 */
export function normalizeTex(input: string): string {
  let tex = input;
  // Unicode → команды
  for (const [re, to] of SYMBOLS) tex = tex.replace(re, to);
  tex = tex.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿ]+/g, (m) => `^{${[...m].map((c) => SUPERSCRIPTS[c]).join("")}}`);
  tex = tex.replace(/[₀₁₂₃₄₅₆₇₈₉₋₊]+/g, (m) => `_{${[...m].map((c) => SUBSCRIPTS[c]).join("")}}`);
  // √x, √{…}, √(…) → \sqrt
  tex = tex.replace(/√\s*(\{|\()/g, (_, b) => (b === "{" ? "\\sqrt{" : "\\sqrt("));
  tex = tex.replace(/√\s*([A-Za-z0-9.]+|\\[a-zA-Z]+)/g, "\\sqrt{$1}");
  tex = tex.replace(/√/g, "\\surd ");
  // arXiv
  tex = tex.replace(/\\bm(?![a-zA-Z])/g, "\\boldsymbol");
  tex = tex.replace(/\\mathbbm(?![a-zA-Z])/g, "\\mathbb");
  const eqnarray = /\\begin\{eqnarray\*?\}/.test(tex);
  tex = tex.replace(/\\(begin|end)\{eqnarray\*?\}/g, "\\$1{aligned}");
  if (eqnarray) {
    // eqnarray: «a &=& b» → «a &= b»
    tex = tex.replace(/&(\s*[^&\\\n]{0,12}?\s*)&/g, "&$1");
  }
  // Нумерация и метки KaTeX не нужна в строке ответа
  tex = tex.replace(/\\(nonumber|notag)(?![a-zA-Z])/g, "").replace(/\\label\{[^}]*\}/g, "");
  // siunitx: \SI{5}{\mega\pascal} → 5\,\mathrm{…}; \si{…} → \mathrm{…}
  const unit = (u: string) => u.replace(/\\per(?![a-zA-Z])/g, "/").replace(/\\(kilo|mega|giga|milli|micro|nano)(?![a-zA-Z])/g, (_, p: string) => ({ kilo: "k", mega: "M", giga: "G", milli: "m", micro: "\\mu ", nano: "n" })[p] ?? p)
    .replace(/\\(metre|meter|second|kelvin|pascal|newton|watt|joule|kilogram|gram|bar|hertz|ampere|volt)(?![a-zA-Z])/g, (_, n: string) => ({ metre: "m", meter: "m", second: "s", kelvin: "K", pascal: "Pa", newton: "N", watt: "W", joule: "J", kilogram: "kg", gram: "g", bar: "bar", hertz: "Hz", ampere: "A", volt: "V" })[n] ?? n)
    .replace(/\\(squared)(?![a-zA-Z])/g, "^2").replace(/\\(cubed)(?![a-zA-Z])/g, "^3");
  tex = tex.replace(/\\SI\{([^{}]*)\}\{([^{}]*)\}/g, (_, n: string, u: string) => `${n}\\,\\mathrm{${unit(u)}}`);
  tex = tex.replace(/\\si\{([^{}]*)\}/g, (_, u: string) => `\\mathrm{${unit(u)}}`);
  // Десятичная запятая между цифрами: 0,5 → 0{,}5
  tex = tex.replace(/(\d),(?=\d)/g, "$1{,}");
  // Кириллица в индексах: T_{ст} → T_{\text{ст}}, α_г → α_{\text{г}}
  tex = tex.replace(new RegExp(`([_^])([${CYR}])`, "g"), "$1{\\text{$2}}");
  tex = tex.replace(/([_^])\{([^{}]*)\}/g, (all, mark: string, body: string) =>
    new RegExp(`[${CYR}]`).test(body) ? `${mark}{${body.replace(new RegExp(`(\\\\[a-zA-Z]+\\{)?([${CYR}][${CYR}\\s.\\-]*)`, "g"), (m, cmd: string | undefined, run: string) => (cmd ? m : `\\text{${run}}`))}}` : all);
  // Неэкранированный % обрезал бы остаток формулы
  tex = tex.replace(/(^|[^\\])%/g, "$1\\%").replace(/(^|[^\\])%/g, "$1\\%");
  return tex;
}
