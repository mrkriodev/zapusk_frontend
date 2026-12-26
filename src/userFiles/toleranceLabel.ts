import { t } from "../i18n/i18n";

/** Коды tolerance_kind сервера (одинаковы для STEP и рамок PDF) → ключ словаря */
const KIND: Record<string, string> = {
  Angularity: "Допуск наклона",
  CircularRunout: "Допуск радиального или торцового биения",
  CircularityOrRoundness: "Допуск круглости",
  Coaxiality: "Допуск соосности",
  Concentricity: "Допуск концентричности",
  Cylindricity: "Допуск цилиндричности",
  Flatness: "Допуск плоскостности",
  Parallelism: "Допуск параллельности",
  Perpendicularity: "Допуск перпендикулярности",
  Position: "Позиционный допуск",
  ProfileOfLine: "Допуск формы заданного профиля",
  ProfileOfSurface: "Допуск формы заданной поверхности",
  Straightness: "Допуск прямолинейности",
  Symmetry: "Допуск симметричности",
  TotalRunout: "Допуск полного биения",
};
const GENERAL = "Допуск формы или расположения";

/** Уточнения в скобках после рамки; незнакомое уточнение остаётся как прислал сервер */
const EXTRA = new Set([
  "по контуру", "по всей поверхности", "в свободном состоянии", "касательная плоскость",
  "общая зона", "статистический допуск", "базы не разобраны",
]);

// «позиционный допуск: ⌖ | ⌀0.5 | A (по контуру)» → подпись сервера, рамка, уточнения
const RAW = /^(?:допуск|позиционный допуск)[^:|]*:\s*(.*?)(?:\s\(([^()]*)\))?$/i;

/** Подпись допуска на языке интерфейса с рамкой файла. Не допуск, незнакомый код или старый ответ — null (показать label_raw) */
export function toleranceLabel(kind: string | null | undefined, raw: string): string | null {
  // null приходит и у обычных параметров: общую подпись ставим, только если сервер сам назвал значение допуском
  const name = kind == null
    ? (kind === null && raw.toLowerCase().startsWith(GENERAL.toLowerCase()) ? GENERAL : null)
    : Object.hasOwn(KIND, kind) ? KIND[kind] : null;
  if (!name) return null;
  const m = RAW.exec(raw);
  const frame = m ? m[1] : raw.toLowerCase() === name.toLowerCase() ? "" : raw;
  const extra = m?.[2]?.split(", ").map((x) => (EXTRA.has(x) ? t(x) : x)).join(", ");
  return `${t(name)}${frame ? `: ${frame}` : ""}${extra ? ` (${extra})` : ""}`;
}
