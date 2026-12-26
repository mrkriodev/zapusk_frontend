// Ссылки в ответах ассистента вида «[Сравнить](/v1/conversations/…/design-series/…/comparison)».
// Путь /v1/… — адрес API: в браузере напрямую не открывается (нужен вход), поэтому ссылки серии вариантов
// превращаются в действия сайта (кнопки под ответом), а остальные /v1/-ссылки — в текст подписи без адреса.
// Работает и для старых сообщений истории: разбирается текст сообщения при показе.

export type SeriesAction = {
  kind: "series" | "comparison";
  conversationId: string;
  version: number;
  seriesId: string;
};

const LINK = /\[([^\]\n]*)\]\((\/v1\/[^)\s]*)\)/g;
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const SERIES = new RegExp(`^/v1/conversations/(${UUID})/cad/(\\d+)/design-series/(${UUID})(/comparison)?/?$`);

/** Текст без ссылок API и действия серии из него (по одному каждого вида на серию) */
export function seriesLinks(text: string): { text: string; actions: SeriesAction[] } {
  if (!text.includes("](/v1/")) return { text, actions: [] };
  const actions: SeriesAction[] = [];
  const out = text.replace(LINK, (_m, label: string, path: string) => {
    const hit = SERIES.exec(path);
    if (!hit) return label.trim();
    const action: SeriesAction = { kind: hit[4] ? "comparison" : "series", conversationId: hit[1], version: Number(hit[2]), seriesId: hit[3] };
    if (!actions.some((a) => a.kind === action.kind && a.seriesId === action.seriesId)) actions.push(action);
    return "";
  });
  // строки, где была только ссылка, убираем; хвостовые пробелы — тоже
  const before = text.split("\n");
  const lines = out.split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  const kept = lines.filter((l, i) => l.trim() !== "" || before[i].trim() === "");
  // «Подробности» и «Серия» ведут на один экран; сравнение — первым, если есть
  actions.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "comparison" ? -1 : 1));
  return { text: kept.join("\n").replace(/\s+$/, ""), actions };
}
