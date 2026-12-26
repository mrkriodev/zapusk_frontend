// Ссылки в ответах ассистента вида «[Сравнить](/v1/conversations/…/design-series/…/comparison)».
// Путь /v1/… — адрес API: в браузере напрямую не открывается (нужен вход), поэтому ссылки серии вариантов
// превращаются в действия сайта (кнопки под ответом, seriesActions.ts — в отдельном чанке), а остальные
// /v1/-ссылки — в текст подписи без адреса. Работает и для старых сообщений истории: разбирается текст при показе.
// Здесь — только то, что нужно основному чанку: убрать разметку и собрать пути серии.

const LINK = /\[([^\]\n]*)\]\((\/v1\/[^)\s]*)\)/g;
const SERIES = /^\/v1\/conversations\/[\da-f-]{36}\/cad\/\d+\/design-series\/[\da-f-]{36}(\/comparison)?\/?$/i;

/** Текст без ссылок API и пути серии вариантов из него */
export function seriesLinks(text: string): { text: string; links: string[] } {
  const links: string[] = [];
  if (!text.includes("](/v1/")) return { text, links };
  const before = text.split("\n");
  const out = text.replace(LINK, (_m, label: string, path: string) => (SERIES.test(path) ? (links.push(path), "") : label.trim()));
  // строки, где была только ссылка, убираем; хвостовые пробелы — тоже
  const kept = out.split("\n").map((l) => l.trimEnd()).filter((l, i) => l || !before[i].trim());
  return { text: kept.join("\n").trimEnd(), links };
}
