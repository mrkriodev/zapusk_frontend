/** «Суть» идеи для сервера (POST /ideas: title обязателен, 1–120 символов) — из единого поля «Описание идеи».
 *  Первая непустая строка описания; длиннее 120 символов — обрезка по слову и «…». Считаем по символам Unicode, как сервер. */
export const IDEA_TITLE_MAX = 120;

export function ideaTitleFrom(description: string, max = IDEA_TITLE_MAX): string {
  const firstLine = description.trim().split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  const line = firstLine.replace(/\s+/g, " ");
  const chars = Array.from(line);
  if (chars.length <= max) return line;
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  const head = space >= Math.floor(max / 2) ? cut.slice(0, space) : cut;
  return head.replace(/[\s,.;:—–-]+$/u, "") + "…";
}
