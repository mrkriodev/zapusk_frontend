// Размеры строкой (src/userFiles/dimText.ts) — таблица случаев, без браузера: npx jiti e2e/dim_text_check.mts
import { angleText, dimLabel, dimNumber, dimText, tolText } from "../src/userFiles/dimText.ts";

const eq = (got: string, want: string, what: string) => { if (got !== want) throw new Error(`${what}: «${got}» != «${want}»`); };
const M = "\u2212";
const NB = "\u00a0";

type D = Parameters<typeof dimText>[0];
// [размер, ru с единицей, ru как на чертеже (паспорт), en с единицей, zh с единицей]
const CASES: [D, string, string, string, string][] = [
  // знаки ⌀, R, M
  [{ value: 16, unit: "mm", prefix: "⌀" }, `⌀16${NB}мм`, "⌀16", `⌀16${NB}mm`, `⌀16${NB}毫米`],
  [{ value: 8, unit: "mm", prefix: "R" }, `R8${NB}мм`, "R8", `R8${NB}mm`, `R8${NB}毫米`],
  [{ value: 12, unit: "mm", prefix: "M" }, "M12", "M12", "M12", "M12"],
  [{ value: 20, unit: "mm", prefix: "S⌀" }, `S⌀20${NB}мм`, "S⌀20", `S⌀20${NB}mm`, `S⌀20${NB}毫米`],
  [{ value: 5, unit: "mm", prefix: "X" }, `5${NB}мм`, "5", `5${NB}mm`, `5${NB}毫米`],
  // посадка с отклонениями: нулевое отклонение не пишем, со знаком посадки — в скобках
  [{ value: 8, unit: "mm", prefix: "⌀", fit: "H10", tol_plus: 0.058, tol_minus: 0 }, `⌀8 H10 (+0,058)${NB}мм`, "⌀8 H10 (+0,058)", `⌀8 H10 (+0.058)${NB}mm`, `⌀8 H10 (+0.058)${NB}毫米`],
  [{ value: 20, unit: "mm", fit: "h6", tol_plus: 0, tol_minus: -0.013 }, `20 h6 (${M}0,013)${NB}мм`, `20 h6 (${M}0,013)`, `20 h6 (${M}0.013)${NB}mm`, `20 h6 (${M}0.013)${NB}毫米`],
  [{ value: 12, unit: "mm", fit: "H7", tol_plus: 0.018 }, `12 H7 (+0,018)${NB}мм`, "12 H7 (+0,018)", `12 H7 (+0.018)${NB}mm`, `12 H7 (+0.018)${NB}毫米`],
  [{ value: 40, unit: "mm", fit: "h7" }, `40 h7${NB}мм`, "40 h7", `40 h7${NB}mm`, `40 h7${NB}毫米`],
  [{ value: 10, unit: "mm", fit: "js6", tol_plus: 0.0045, tol_minus: -0.0045 }, `10 js6 (±0,0045)${NB}мм`, "10 js6 (±0,0045)", `10 js6 (±0.0045)${NB}mm`, `10 js6 (±0.0045)${NB}毫米`],
  // одно отклонение без посадки
  [{ value: 3, unit: "mm", tol_plus: 0.14 }, `3 (+0,14)${NB}мм`, "3 (+0,14)", `3 (+0.14)${NB}mm`, `3 (+0.14)${NB}毫米`],
  [{ value: 3, unit: "mm", tol_minus: -0.14 }, `3 (${M}0,14)${NB}мм`, `3 (${M}0,14)`, `3 (${M}0.14)${NB}mm`, `3 (${M}0.14)${NB}毫米`],
  // оба минуса, оба плюса, плюс и минус, симметричный ±, оба нуля
  [{ value: 40, unit: "mm", tol_plus: -0.025, tol_minus: -0.05 }, `40 (${M}0,025 ${M}0,05)${NB}мм`, `40 (${M}0,025 ${M}0,05)`, `40 (${M}0.025 ${M}0.05)${NB}mm`, `40 (${M}0.025 ${M}0.05)${NB}毫米`],
  [{ value: 30, unit: "mm", tol_plus: 0.2, tol_minus: 0.1 }, `30 (+0,2 +0,1)${NB}мм`, "30 (+0,2 +0,1)", `30 (+0.2 +0.1)${NB}mm`, `30 (+0.2 +0.1)${NB}毫米`],
  [{ value: 30, unit: "mm", tol_plus: 0.1, tol_minus: -0.05 }, `30 (+0,1 ${M}0,05)${NB}мм`, `30 (+0,1 ${M}0,05)`, `30 (+0.1 ${M}0.05)${NB}mm`, `30 (+0.1 ${M}0.05)${NB}毫米`],
  [{ value: 25, unit: "mm", tol_plus: 0.15, tol_minus: -0.15 }, `25 ±0,15${NB}мм`, "25 ±0,15", `25 ±0.15${NB}mm`, `25 ±0.15${NB}毫米`],
  [{ value: 25, unit: "mm", tol_plus: 0, tol_minus: 0 }, `25${NB}мм`, "25", `25${NB}mm`, `25${NB}毫米`],
  [{ value: 25, unit: "mm", tol_plus: null, tol_minus: null }, `25${NB}мм`, "25", `25${NB}mm`, `25${NB}毫米`],
  // дробные номиналы и длинные хвосты
  [{ value: 2.5, unit: "mm" }, `2,5${NB}мм`, "2,5", `2.5${NB}mm`, `2.5${NB}毫米`],
  [{ value: 1500, unit: "mm" }, `1500${NB}мм`, "1500", `1500${NB}mm`, `1500${NB}毫米`],
  // разряды — от пяти цифр (как у formatNumber): 12 500 / 12,500
  [{ value: 12500, unit: "mm" }, `12${NB}500${NB}мм`, `12${NB}500`, `12,500${NB}mm`, `12,500${NB}毫米`],
  [{ value: 1234567.25, unit: "mm" }, `1${NB}234${NB}567,25${NB}мм`, `1${NB}234${NB}567,25`, `1,234,567.25${NB}mm`, `1,234,567.25${NB}毫米`],
  [{ value: 0.1 + 0.2, unit: "mm" }, `0,3${NB}мм`, "0,3", `0.3${NB}mm`, `0.3${NB}毫米`],
  // углы: градусы и минуты, без «deg»
  [{ value: 37.633333, unit: "deg" }, "37°38′", "37°38′", "37°38′", "37°38′"],
  [{ value: 45, unit: "deg" }, "45°", "45°", "45°", "45°"],
  [{ value: 30.5, unit: "deg", tol_plus: 0.5, tol_minus: -0.5 }, "30°30′ ±0°30′", "30°30′ ±0°30′", "30°30′ ±0°30′", "30°30′ ±0°30′"],
  [{ value: 12.504167, unit: "deg" }, "12°30′15″", "12°30′15″", "12°30′15″", "12°30′15″"],
];
for (const [d, ru, drawing, en, zh] of CASES) {
  const what = JSON.stringify(d);
  eq(dimText(d, "ru"), ru, `${what} ru`);
  eq(dimText(d, "ru", false), drawing, `${what} ru без единицы`);
  eq(dimText(d, "en"), en, `${what} en`);
  eq(dimText(d, "zh"), zh, `${what} zh`);
}

eq(dimNumber(-25000.5, "ru"), `${M}25${NB}000,5`, "отрицательное с разрядами");
eq(dimNumber(0.000001, "en"), "0.000001", "малое число");
eq(dimNumber(1234567, "ru", false), "1234567", "артикул без разрядов");
eq(dimNumber(1234567.5, "en", false), "1234567.5", "число таблицы без разрядов");
eq(angleText(0.25), "0°15′", "0,25°");
eq(angleText(-10.5), `${M}10°30′`, "−10,5°");
eq(angleText(59.99999), "60°", "59,99999° → 60°");
eq(tolText({ tol_plus: -0.025, tol_minus: -0.05, unit: "mm" }, "ru"), `${M}0,025 ${M}0,05`, "нет «+-»");
for (const [d, label] of [[{ prefix: "⌀" }, "Диаметр"], [{ prefix: "R" }, "Радиус"], [{ prefix: "SR" }, "Радиус"], [{ prefix: "M" }, "Резьба"],
  [{ unit: "deg" }, "Угол"], [{ unit: "mm" }, "Размер"]] as const) eq(dimLabel(d), label, `подпись ${JSON.stringify(d)}`);

console.log(`dim_text_check: ok (${CASES.length * 4} случаев)`);
