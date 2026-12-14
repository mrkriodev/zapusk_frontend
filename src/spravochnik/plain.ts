/** Markdown и LaTeX справочника → простой текст (JSON-LD, запрос в Лабораторию) */

const TEX_SYMBOLS: Record<string, string> = {
  lambda: "λ", rho: "ρ", nu: "ν", sigma: "σ", tau: "τ", gamma: "γ", Delta: "Δ", zeta: "ζ", eta: "η", varepsilon: "ε", epsilon: "ε",
  alpha: "α", mu: "μ", pi: "π", cdot: "·", le: "≤", ge: "≥", approx: "≈", times: "×", quad: " ", qquad: " ", infty: "∞",
};

/** LaTeX → читаемый текст (для JSON-LD и готового запроса в Лабораторию): дроби через «/», греческие буквы символами */
export function texToPlain(tex: string): string {
  let s = tex;
  for (let i = 0; i < 4; i++) s = s.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
  s = s.replace(/\\mathrm\{([^{}]*)\}/g, "$1").replace(/\\(?:left|right)/g, "").replace(/\\[,;!]/g, " ")
    .replace(/\{,\}/g, ",").replace(/\\([A-Za-z]+)/g, (_, name: string) => TEX_SYMBOLS[name] ?? name)
    .replace(/_\{([^{}]*)\}/g, "$1").replace(/_(\w)/g, "$1").replace(/\^\{([^{}]*)\}/g, "^$1").replace(/[{}]/g, "");
  return s.replace(/\s+/g, " ").trim();
}

/** Markdown-текст → простой текст: ссылки, жирный и формулы \( \) */
export function mdToPlain(md: string): string {
  // T224: `код` откладываем целиком — внутри него экранирование не снимается (README), формулы и разметка не трогаются.
  // Экранированная «\`» кода не начинает.
  const codes: string[] = [];
  return md
    .replace(/(?<!\\)`([^`]+)`/g, (_, code: string) => `\uE000${codes.push(code) - 1}\uE000`)
    .replace(/\\\((.+?)\\\)/g, (_, tex: string) => texToPlain(tex))
    .replace(/\\\[(.+?)\\\]/gs, (_, tex: string) => texToPlain(tex))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    // T221: markdown-экранирование (\*, \_, \#…) — сам символ, как в Inline
    .replace(/\\([\\`*_{}#+\-.!|<>~])/g, "$1")
    .replace(/\uE000(\d+)\uE000/g, (_, i: string) => codes[Number(i)])
    .replace(/\s+/g, " ")
    .trim();
}
