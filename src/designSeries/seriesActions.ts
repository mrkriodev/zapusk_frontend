// Пути серии вариантов из ответа (seriesLinks) → действия сайта: «Открыть серию», «Сравнить варианты».

export type SeriesAction = {
  kind: "series" | "comparison";
  conversationId: string;
  version: number;
  seriesId: string;
};

// тот же шаблон, что в seriesLinks: всякая ссылка, убранная из текста, получает кнопку (неверный id — «Не найдено» в окне)
const SERIES = /^\/v1\/conversations\/([\da-f-]{36})\/cad\/(\d+)\/design-series\/([\da-f-]{36})(\/comparison)?\/?$/i;

/** По одному действию каждого вида на серию; сравнение — первым. «Серия» и «Подробности» ведут на один экран */
export function seriesActions(links: string[]): SeriesAction[] {
  const actions: SeriesAction[] = [];
  for (const path of links) {
    const hit = SERIES.exec(path);
    if (!hit) continue;
    const action: SeriesAction = { kind: hit[4] ? "comparison" : "series", conversationId: hit[1], version: Number(hit[2]), seriesId: hit[3] };
    if (!actions.some((a) => a.kind === action.kind && a.seriesId === action.seriesId)) actions.push(action);
  }
  return actions.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "comparison" ? -1 : 1));
}
