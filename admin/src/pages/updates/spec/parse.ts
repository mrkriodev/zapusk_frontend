/**
 * Разбор ТЗ (markdown gist, ~1 МБ) без React: страницы-разделы, оглавление, блоки, поиск.
 * Поддержано то, что встречается в ТЗ: заголовки #…######, абзацы, вложенные списки (- * 1.),
 * таблицы, цитаты, блоки кода ```, разделитель, формулы \[ \] и $$ $$. HTML не выводится.
 * Документ целиком в DOM не кладём: страница — раздел ##, а слишком большие (история изменений
 * под # — сотни КБ) делятся по ###. Якоря — по правилу GitHub (контракт admin_spec, раздел 4); если сервер
 * прислал оглавление (toc с номерами строк), якоря берутся из него — ссылки совпадают с сервером.
 */

export type Block =
  | { kind: "heading"; level: number; text: string; id: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { kind: "table"; head: string[]; align: ("left" | "center" | "right" | null)[]; rows: string[][] }
  | { kind: "math"; tex: string }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "code"; text: string }
  | { kind: "hr" };

export type ListItem = { text: string; children: Block[] };

export type TocItem = { id: string; title: string; level: number; page: number };

export type SpecPage = {
  /** Якорь первого заголовка страницы */
  id: string;
  title: string;
  level: number;
  /** Исходные строки страницы — для поиска и разбора по требованию */
  lines: string[];
  /** Номер первой строки страницы в документе (с 0) */
  start: number;
  /** Заголовки страницы: строка внутри страницы, якорь, текст */
  heads: { line: number; id: string; text: string }[];
};

export type SpecIndex = {
  pages: SpecPage[];
  toc: TocItem[];
  /** якорь → номер страницы */
  pageOf: Map<string, number>;
  /** Заголовок документа (# …), если есть */
  title: string | null;
};

/** Страница больше этого числа символов делится по ### */
export const PAGE_SPLIT_CHARS = 150_000;

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;

/** Текст заголовка для оглавления: без markdown-разметки */
export const plainTitle = (s: string) =>
  s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\\([\\`*_{}#+\-.!|])/g, "$1").trim();

/**
 * Якорь как у GitHub: нижний регистр, удаляется всё, кроме букв (любой алфавит), цифр, «_», «-» и пробела,
 * пробел → «-». Повторы получают «-1», «-2» (см. uniq).
 */
export const anchorOf = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replace(/ /g, "-");

function uniq() {
  const seen = new Map<string, number>();
  return (base: string) => {
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}-${n}`;
  };
}

type RawHeading = { line: number; level: number; text: string; id: string };

/** Заголовки вне блоков кода с уникальными якорями (повтор → «-2», «-3») */
export function scanHeadings(lines: string[], toc?: { line: number; anchor: string }[]): RawHeading[] {
  const out: RawHeading[] = [];
  const next = uniq();
  const fromServer = new Map((toc ?? []).map((t) => [t.line - 1, t.anchor]));
  let fence = false;
  lines.forEach((line, i) => {
    if (FENCE.test(line)) fence = !fence;
    if (fence) return;
    const m = HEADING.exec(line);
    if (!m) return;
    const local = next(anchorOf(m[2]));
    out.push({ line: i, level: m[1].length, text: m[2], id: fromServer.get(i) ?? local });
  });
  return out;
}

const charsOf = (lines: string[], from: number, to: number) => {
  let n = 0;
  for (let i = from; i < to; i++) n += lines[i].length + 1;
  return n;
};

export function indexSpec(md: string, serverToc?: { line: number; anchor: string }[]): SpecIndex {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const heads = scanHeadings(lines, serverToc);
  const title = heads.find((h) => h.level === 1)?.text ?? null;

  // Границы страниц: заголовки # и ##; крупные куски — ещё и по ###
  const cuts = new Set<number>([0]);
  const top = heads.filter((h) => h.level <= 2);
  top.forEach((h) => cuts.add(h.line));
  const sorted = () => [...cuts].sort((a, b) => a - b);
  const bounds = sorted();
  bounds.forEach((start, k) => {
    const end = bounds[k + 1] ?? lines.length;
    if (charsOf(lines, start, end) <= PAGE_SPLIT_CHARS) return;
    heads.filter((h) => h.level === 3 && h.line > start && h.line < end).forEach((h) => cuts.add(h.line));
  });
  const starts = sorted();

  const pages: SpecPage[] = [];
  const pageOf = new Map<string, number>();
  const toc: TocItem[] = [];
  let hi = 0;
  starts.forEach((start, k) => {
    const end = starts[k + 1] ?? lines.length;
    const own: RawHeading[] = [];
    while (hi < heads.length && heads[hi].line < end) own.push(heads[hi++]);
    const chunk = lines.slice(start, end);
    // Пустое вступление до первого заголовка — не страница
    if (!own.length && !chunk.some((l) => l.trim())) return;
    const first = own[0] && own[0].line === start ? own[0] : null;
    const page = pages.length;
    pages.push({
      id: first?.id ?? "intro",
      title: first ? plainTitle(first.text) : "Вступление",
      level: first?.level ?? 1,
      lines: chunk,
      start,
      heads: own.map((h) => ({ line: h.line - start, id: h.id, text: h.text })),
    });
    if (!first) pageOf.set("intro", page);
    own.forEach((h) => {
      pageOf.set(h.id, page);
      if (h.level <= 3) toc.push({ id: h.id, title: plainTitle(h.text), level: h.level, page });
    });
  });
  return { pages, toc, pageOf, title: title ? plainTitle(title) : null };
}

// ── Блоки ────────────────────────────────────────────────────────────────────

/** Ячейки строки таблицы: «|» внутри формул \( \) и `кода` разделителем не считается, «\|» — символ */
export function splitRow(line: string): string[] {
  const s = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  const cells: string[] = [];
  let cur = "";
  let math = false;
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!code && s.startsWith("\\(", i)) math = true;
    if (!code && s.startsWith("\\)", i)) math = false;
    if (c === "`" && !math) code = !code;
    if (c === "\\" && s[i + 1] === "|" && !code) {
      cur += "|";
      i++;
      continue;
    }
    if (c === "|" && !math && !code) {
      cells.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

const indentOf = (l: string) => l.length - l.trimStart().length;

/** Блоки страницы. ids — якоря заголовков этой страницы по порядку (из indexSpec), чтобы не разойтись с оглавлением */
export function parseBlocks(lines: string[], ids?: string[]): Block[] {
  const queue = ids ? [...ids] : null;
  const next = uniq();
  const idFor = (text: string) => (queue && queue.length ? queue.shift()! : next(anchorOf(text)));
  return parseLines(lines, idFor);
}

function parseLines(lines: string[], idFor: (text: string) => string): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  const startsBlock = (l: string, next?: string) =>
    HEADING.test(l.trim()) || FENCE.test(l) || LIST_ITEM.test(l) || /^\s*>/.test(l) || HR.test(l) ||
    /^\s*(\\\[|\$\$)/.test(l) || (l.trim().startsWith("|") && next !== undefined && TABLE_SEP.test(next));
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) buf.push(lines[i++]);
      i++;
      blocks.push({ kind: "code", text: buf.join("\n") });
      continue;
    }
    const h = HEADING.exec(trimmed);
    if (h) {
      blocks.push({ kind: "heading", level: h[1].length, text: h[2], id: idFor(h[2]) });
      i++;
      continue;
    }
    if (HR.test(line) && !LIST_ITEM.test(line)) {
      blocks.push({ kind: "hr" });
      i++;
      continue;
    }
    const mathOpen = /^(\\\[|\$\$)/.exec(trimmed);
    if (mathOpen) {
      const close = mathOpen[1] === "$$" ? "$$" : "\\]";
      const buf: string[] = [];
      let rest = trimmed.slice(2);
      while (!rest.includes(close) && i + 1 < lines.length) {
        buf.push(rest);
        rest = lines[++i].trim();
      }
      const at = rest.indexOf(close);
      buf.push(at >= 0 ? rest.slice(0, at) : rest);
      blocks.push({ kind: "math", tex: buf.join("\n").trim() });
      i++;
      continue;
    }
    if (trimmed.startsWith("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const head = splitRow(trimmed);
      const align = splitRow(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]));
      blocks.push({ kind: "table", head, align, rows });
      continue;
    }
    if (/^>/.test(trimmed)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push({ kind: "quote", blocks: parseLines(buf, idFor) });
      continue;
    }
    const li = LIST_ITEM.exec(line);
    if (li) {
      const base = li[1].length;
      const ordered = /\d/.test(li[2]);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i]);
        if (!m || m[1].length !== base || /\d/.test(m[2]) !== ordered) break;
        const text = [m[3]];
        const nested: string[] = [];
        i++;
        while (i < lines.length) {
          const cur = lines[i];
          if (!cur.trim()) {
            // Пустая строка: продолжение пункта, только если дальше отступ глубже
            const next = lines[i + 1];
            if (next !== undefined && next.trim() && indentOf(next) > base) {
              if (nested.length) nested.push("");
              i++;
              continue;
            }
            break;
          }
          const ind = indentOf(cur);
          if (ind <= base && (LIST_ITEM.test(cur) || startsBlock(cur, lines[i + 1]))) break;
          if (ind > base && (LIST_ITEM.test(cur) || nested.length || startsBlock(cur.trim(), lines[i + 1]?.trim()))) nested.push(cur.slice(Math.min(ind, base + 2)));
          else text.push(cur.trim());
          i++;
        }
        // Пустая строка между пунктами одного списка
        if (i < lines.length && !lines[i].trim()) {
          const next = lines[i + 1] !== undefined ? LIST_ITEM.exec(lines[i + 1]) : null;
          if (next && next[1].length === base && /\d/.test(next[2]) === ordered) i++;
        }
        items.push({ text: text.join(" "), children: nested.length ? parseLines(nested, idFor) : [] });
      }
      blocks.push({ kind: "list", ordered, start: ordered ? parseInt(li[2], 10) || 1 : 1, items });
      continue;
    }
    const buf = [trimmed];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) buf.push(lines[i++].trim());
    blocks.push({ kind: "paragraph", text: buf.join(" ") });
  }
  return blocks;
}

// ── Поиск ────────────────────────────────────────────────────────────────────

export type SearchHit = { page: number; anchor: string; section: string; before: string; match: string; after: string; nth: number };

const stripMd = (s: string) => s.replace(/^\s*(#{1,6}|[-*+]|\d+[.)]|>)\s+/, "").replace(/\*\*|`|\\(?=[\\`*_{}#+\-.!|])/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\|/g, " · ");

export const SEARCH_MIN = 2;
export const SEARCH_LIMIT = 200;

/**
 * Поиск без учёта регистра по видимому тексту (разметка снята). nth — номер совпадения на странице,
 * по нему страница прокручивается к нужной подсветке.
 */
export function searchSpec(index: SpecIndex, query: string, limit = SEARCH_LIMIT): { hits: SearchHit[]; total: number } {
  const q = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  let total = 0;
  if (q.length < SEARCH_MIN) return { hits, total };
  index.pages.forEach((page, p) => {
    const byLine = new Map(page.heads.map((h) => [h.line, h]));
    let anchor = page.id;
    let section = page.title;
    let nth = 0;
    page.lines.forEach((raw, ln) => {
      const h = byLine.get(ln);
      if (h) {
        anchor = h.id;
        section = plainTitle(h.text);
      }
      if (TABLE_SEP.test(raw)) return;
      const text = stripMd(raw);
      const low = text.toLowerCase();
      let at = low.indexOf(q);
      while (at >= 0) {
        total++;
        if (hits.length < limit) {
          const from = Math.max(0, at - 60);
          const to = Math.min(text.length, at + q.length + 60);
          hits.push({ page: p, anchor, section, before: (from > 0 ? "…" : "") + text.slice(from, at), match: text.slice(at, at + q.length), after: text.slice(at + q.length, to) + (to < text.length ? "…" : ""), nth });
        }
        nth++;
        at = low.indexOf(q, at + q.length);
      }
    });
  });
  return { hits, total };
}

/** Якоря заголовков страницы по порядку — для parseBlocks, чтобы совпали с оглавлением */
export const pageAnchors = (page: SpecPage) => page.heads.map((h) => h.id);

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
