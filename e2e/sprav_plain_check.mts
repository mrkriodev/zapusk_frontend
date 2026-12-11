// T224: mdToPlain справочника без браузера: npx jiti e2e/sprav_plain_check.mts
// Экранирование снимается вне `кода` и сохраняется внутри него (src/spravochnik/README.md), формулы — текстом.
import { mdToPlain } from "../src/spravochnik/plain.ts";

const cases: [string, string][] = [
  ["\\* ≤ 0,010 %", "* ≤ 0,010 %"],
  ["сталь 09Г2С\\_1 и \\#5", "сталь 09Г2С_1 и #5"],
  ["путь `C:\\*.md` и `a\\_b`", "путь C:\\*.md и a\\_b"],
  ["код `**не жирный**` и **жирный**", "код **не жирный** и жирный"],
  ["`\\(x\\)` и \\(\\alpha\\)", "\\(x\\) и α"],
  ["знак \\` не код, а `\\\\` — код", "знак ` не код, а \\\\ — код"],
  ["[ссылка](https://zapusk.io) \\| дальше", "ссылка | дальше"],
];
let fails = 0;
for (const [md, want] of cases) {
  const got = mdToPlain(md);
  if (got !== want) { fails++; console.error(`FAIL ${JSON.stringify(md)} → ${JSON.stringify(got)}, ожидалось ${JSON.stringify(want)}`); }
}
if (fails) process.exit(1);
console.log(`sprav_plain_check: ${cases.length} проверок OK`);
