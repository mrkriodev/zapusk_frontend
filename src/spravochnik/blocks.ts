/**
 * Разбор markdown страниц справочника в блоки (без React): заголовки ##/###, абзацы, списки, таблицы,
 * формулы \[ \] и директивы {{…}}. Рисует блоки src/spravochnik/markdown.tsx.
 */

export type Block =
  | { kind: "heading"; level: 2 | 3; text: string; id: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: ListItem[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "math"; tex: string }
  | { kind: "directive"; name: string };

export type ListItem = { text: string; children: Block[] };

const translit: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

export const headingId = (text: string) =>
  text.toLowerCase().replace(/\\\(.+?\\\)/g, "").split("").map((c) => translit[c] ?? c).join("")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";

/** Ячейки строки таблицы: «|» внутри формул \( \) разделителем не считается */
function splitRow(line: string): string[] {
  const s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  let inMath = false;
  for (let i = 0; i < s.length; i++) {
    if (s.startsWith("\\(", i)) inMath = true;
    if (s.startsWith("\\)", i)) inMath = false;
    if (s[i] === "|" && !inMath && s[i - 1] !== "\\") {
      cells.push(cur.trim());
      cur = "";
    } else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

const LIST_ITEM = /^(\s*)(-|\d+\.)\s+(.*)$/;

export function parseBlocks(md: string): Block[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  return parseLines(lines);
}

function parseLines(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    const dir = /^\{\{(\w+)\}\}$/.exec(trimmed);
    if (dir) {
      blocks.push({ kind: "directive", name: dir[1] });
      i++;
      continue;
    }
    const h = /^(#{2,3})\s+(.*)$/.exec(trimmed);
    if (h) {
      blocks.push({ kind: "heading", level: h[1].length as 2 | 3, text: h[2].trim(), id: headingId(h[2]) });
      i++;
      continue;
    }
    if (trimmed.startsWith("\\[")) {
      const buf: string[] = [];
      let rest = trimmed.slice(2);
      while (!rest.includes("\\]") && i + 1 < lines.length) {
        buf.push(rest);
        i++;
        rest = lines[i].trim();
      }
      buf.push(rest.slice(0, rest.indexOf("\\]") >= 0 ? rest.indexOf("\\]") : undefined));
      blocks.push({ kind: "math", tex: buf.join("\n").trim() });
      i++;
      continue;
    }
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]));
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    const li = LIST_ITEM.exec(line);
    if (li) {
      const base = li[1].length;
      const ordered = li[2] !== "-";
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i]);
        if (!m || m[1].length !== base || (m[2] !== "-") === !ordered) break;
        const text = [m[3]];
        const nested: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim()) {
          const n = LIST_ITEM.exec(lines[i]);
          const indent = lines[i].length - lines[i].trimStart().length;
          if (n && indent <= base) break;
          if (indent > base && (n || nested.length)) nested.push(lines[i].slice(Math.min(indent, base + 2)));
          else text.push(lines[i].trim());
          i++;
        }
        // Пустая строка между пунктами одного списка
        if (i < lines.length && !lines[i].trim() && i + 1 < lines.length) {
          const next = LIST_ITEM.exec(lines[i + 1]);
          if (next && next[1].length === base && (next[2] !== "-") === ordered) i++;
        }
        items.push({ text: text.join(" "), children: nested.length ? parseLines(nested) : [] });
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const para: string[] = [trimmed];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|\||\\\[|\{\{)/.test(lines[i].trim()) && !LIST_ITEM.exec(lines[i])) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ kind: "paragraph", text: para.join(" ") });
  }
  return blocks;
}
