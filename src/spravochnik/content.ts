import { parseFrontmatter, stripReviewMarks } from "./frontmatter";
import { SECTIONS, type SectionId } from "./sections";

/**
 * Страницы справочника: src/spravochnik/content/<раздел>/<slug>.md (данные, не код).
 * Пометки [проверить …] остаются в исходнике для инженера и вырезаются здесь.
 * reviewed: false — страница видна, но закрыта от индексации (noindex) и не попадает в sitemap.
 */
export type CalculatorId = "deflection" | "strength" | "pipe" | "section";

export type FaqItem = { q: string; a: string };

export type SpravPage = {
  section: SectionId;
  slug: string;
  path: string;
  order: number;
  title: string;
  description: string;
  h1: string;
  updated: string;
  reviewed: boolean;
  calculator?: CalculatorId;
  labPrompt: string;
  labNote: string;
  ask: string;
  /** Тело без пометок; {{calculator}} и {{lab}} — места калькулятора и блока «Посчитать в Лаборатории» */
  body: string;
  faq: FaqItem[];
};

const files = import.meta.glob("./content/*/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const CALCULATORS: readonly CalculatorId[] = ["deflection", "strength", "pipe", "section"];

/** Вопросы раздела «## FAQ»: абзацы вида «**Вопрос?** Ответ» */
export function extractFaq(body: string): FaqItem[] {
  const m = /^## FAQ\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(body);
  if (!m) return [];
  return m[1].split(/\n\s*\n/).map((p) => /^\*\*(.+?)\*\*\s*([\s\S]+)$/.exec(p.trim())).filter((x): x is RegExpExecArray => Boolean(x))
    .map((x) => ({ q: x[1].trim(), a: x[2].trim() }));
}

/** Тексты страницы — то, что переводится (content-en, content-zh); остальное (раздел, порядок, reviewed…) — из русского файла */
export type SpravText = Pick<SpravPage, "title" | "description" | "h1" | "labPrompt" | "labNote" | "ask" | "body" | "faq">;

export function textOf(raw: string): SpravText {
  const { data, body: rawBody } = parseFrontmatter(raw);
  const body = stripReviewMarks(rawBody);
  return {
    title: data.title ?? "",
    description: data.description ?? "",
    h1: data.h1 ?? data.title ?? "",
    labPrompt: stripReviewMarks(data.lab_prompt ?? ""),
    labNote: stripReviewMarks(data.lab_note ?? ""),
    ask: stripReviewMarks(data.ask ?? ""),
    body,
    faq: extractFaq(body),
  };
}

function toPage(file: string, raw: string): SpravPage {
  const { data, body: rawBody } = parseFrontmatter(raw);
  const [, section, slug] = /\.\/content\/([^/]+)\/([^/]+)\.md$/.exec(file) ?? [];
  if (!SECTIONS.some((s) => s.id === section)) throw new Error(`справочник: неизвестный раздел ${file}`);
  if (data.slug && data.slug !== slug) throw new Error(`справочник: slug ${data.slug} не совпадает с именем файла ${file}`);
  const body = stripReviewMarks(rawBody);
  const calculator = CALCULATORS.find((c) => c === data.calculator);
  return {
    section: section as SectionId,
    slug,
    path: `/spravochnik/${section}/${slug}`,
    order: Number(data.order ?? 0),
    title: data.title ?? slug,
    description: data.description ?? "",
    h1: data.h1 ?? data.title ?? slug,
    updated: data.updated ?? "",
    reviewed: data.reviewed === "true",
    calculator,
    labPrompt: stripReviewMarks(data.lab_prompt ?? ""),
    labNote: stripReviewMarks(data.lab_note ?? ""),
    ask: stripReviewMarks(data.ask ?? ""),
    body,
    faq: extractFaq(body),
  };
}

export const SPRAV_PAGES: SpravPage[] = Object.entries(files).map(([f, raw]) => toPage(f, raw)).sort((a, b) => a.order - b.order);

export const findPage = (section: string | undefined, slug: string | undefined) =>
  SPRAV_PAGES.find((p) => p.section === section && p.slug === slug);

export const pagesOf = (section: SectionId) => SPRAV_PAGES.filter((p) => p.section === section);

/** Хотя бы одна страница проверена инженером: тогда главная справочника открыта для индексации */
export const anyReviewed = () => SPRAV_PAGES.some((p) => p.reviewed);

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
  return md
    .replace(/\\\((.+?)\\\)/g, (_, tex: string) => texToPlain(tex))
    .replace(/\\\[(.+?)\\\]/gs, (_, tex: string) => texToPlain(tex))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    // T221: markdown-экранирование (\*, \_, \#…) — сам символ, как в Inline
    .replace(/\\([\\`*_{}#+\-.!|<>~])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
