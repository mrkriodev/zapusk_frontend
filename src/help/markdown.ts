// Раздел «Инструкция» (/help): разбор статей. Свой маленький парсер вместо библиотеки — статьи пишутся
// узким подмножеством Markdown (см. src/help/README.md), а HTML из файлов не вставляется в страницу:
// всё рисуется React-элементами, поэтому разметка в тексте статьи не может ничего сломать.

export type Frontmatter = Record<string, string>;

/** Шапка `---\nkey: value\n---` в начале файла. Значения — строки, кавычки по краям снимаются. */
export function parseFrontmatter(source: string): { data: Frontmatter; body: string } {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data: Frontmatter = {};
  for (const line of match[1].split("\n")) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    data[kv[1]] = kv[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return { data, body: text.slice(match[0].length) };
}

/** Строчные элементы: **жирный**, `код`, [текст](адрес) */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: Inline[] };

export type Block =
  | { type: "heading"; level: 2 | 3; id: string; text: string; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "note"; tone: "info" | "warning"; children: Block[] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] };

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** Якорь заголовка латиницей: «Чат с ИИ-инженером» → chat-s-ii-inzhenerom */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .split("")
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

/** Текст без разметки — для поиска и оглавления */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === "text" || n.type === "code" ? n.text : inlineText(n.children))).join("");
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ type: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^`([^`]+)`/.exec(rest))) {
      flush();
      out.push({ type: "code", text: m[1] });
      i += m[0].length;
    } else if ((m = /^\*\*(.+?)\*\*/.exec(rest))) {
      flush();
      out.push({ type: "strong", children: parseInline(m[1]) });
      i += m[0].length;
    } else if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest))) {
      flush();
      out.push({ type: "link", href: m[2], children: parseInline(m[1]) });
      i += m[0].length;
    } else {
      buf += src[i];
      i += 1;
    }
  }
  flush();
  return out;
}

const splitRow = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => parseInline(c.trim()));

/**
 * Блоки статьи: `## `/`### ` заголовки (якорь — из текста или явный `{#id}`), абзацы, списки `- ` и `1. `,
 * заметки `> ` (`> [!warning]` — предупреждение), таблицы `| a | b |`.
 */
export function parseMarkdown(body: string): Block[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  const uniqueId = (id: string) => {
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return n ? `${id}-${n + 1}` : id;
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const heading = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
    if (heading) {
      const explicit = /\s*\{#([a-z0-9-]+)\}$/.exec(heading[2]);
      const text = explicit ? heading[2].slice(0, explicit.index) : heading[2];
      const children = parseInline(text);
      blocks.push({ type: "heading", level: heading[1].length as 2 | 3, id: uniqueId(explicit?.[1] ?? slugify(inlineText(children))), text: inlineText(children), children });
      i += 1;
      continue;
    }
    if (line.startsWith(">")) {
      const inner: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) inner.push(lines[i++].replace(/^>\s?/, ""));
      let tone: "info" | "warning" = "info";
      if (/^\[!(warning|info)\]\s*$/i.test(inner[0] ?? "")) tone = inner.shift()!.toLowerCase().includes("warning") ? "warning" : "info";
      blocks.push({ type: "note", tone, children: parseMarkdown(inner.join("\n")) });
      continue;
    }
    if (/^\|.*\|\s*$/.test(line) && /^\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const head = splitRow(line);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(splitRow(lines[i++]));
      blocks.push({ type: "table", head, rows });
      continue;
    }
    const bullet = /^\s*([-*]|\d+\.)\s+/;
    if (bullet.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: Inline[][] = [];
      while (i < lines.length && bullet.test(lines[i])) {
        let item = lines[i].replace(bullet, "");
        i += 1;
        // Продолжение пункта — строка с отступом
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !bullet.test(lines[i])) item += " " + lines[i++].trim();
        items.push(parseInline(item));
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|>|\s*([-*]|\d+\.)\s|\|)/.test(lines[i])) para.push(lines[i++].trim());
    if (!para.length) para.push(lines[i++].trim());
    blocks.push({ type: "paragraph", children: parseInline(para.join(" ")) });
  }
  return blocks;
}

/** Весь текст блока — для поиска */
export function blockText(block: Block): string {
  switch (block.type) {
    case "heading":
      return block.text;
    case "paragraph":
      return inlineText(block.children);
    case "list":
      return block.items.map(inlineText).join(" ");
    case "note":
      return block.children.map(blockText).join(" ");
    case "table":
      return [block.head, ...block.rows].map((row) => row.map(inlineText).join(" ")).join(" ");
  }
}
