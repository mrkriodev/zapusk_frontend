/**
 * Формулы из реальных ответов и фрагментов ядра знаний (публичная ручка POST /rag/ask test-бэкенда):
 * доля формул, которые KaTeX рисует без ошибки, отдельно по каждому источнику, и список неудач с причинами.
 * Запуск: npx jiti e2e/math_corpus_check.mts <каталог с ответами *.json> [отчёт.md]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { splitMath } from "../src/math/mathParse";
import { renderTex } from "../src/math/katexCore";

type Source = { source?: string; excerpt?: string };
type Answer = { query?: string; answer?: string; sources?: Source[]; assistant_message?: { content?: string } };

const dir = process.argv[2] ?? "e2e/out/kb";
const reportPath = process.argv[3];
const seen = new Map<string, number>(); // источник → число фрагментов в ответах
const formulas = new Map<string, { tex: string; raw: string; display: boolean; source: string; scope: string[] }>();

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  let data: Answer;
  try { data = JSON.parse(readFileSync(join(dir, file), "utf8")); } catch { continue; }
  // Ответ Лаборатории (POST /conversations/{id}/chat) приводим к виду /rag/ask
  if (!data.answer && data.assistant_message?.content) data = { ...data, answer: data.assistant_message.content };
  if (!data.answer && !data.sources) continue;
  const add = (text: string | undefined, source: string) => {
    if (!text) return;
    for (const seg of splitMath(text)) {
      if (seg.type !== "math") continue;
      const key = `${source}\u0000${seg.raw}`;
      if (!formulas.has(key)) formulas.set(key, { tex: seg.tex, raw: seg.raw, display: seg.display, source, scope: [text] });
    }
  };
  add(data.answer, "Ответ модели");
  for (const s of data.sources ?? []) {
    const name = (s.source ?? "?").replace(/\.pdf$/i, "");
    seen.set(name, (seen.get(name) ?? 0) + 1);
    add(s.excerpt, name);
  }
}

const bySource = new Map<string, { ok: number; total: number }>();
const failures: { source: string; raw: string; error: string }[] = [];
for (const f of formulas.values()) {
  const r = renderTex(f.tex, f.display, f.scope);
  const stat = bySource.get(f.source) ?? { ok: 0, total: 0 };
  stat.total++;
  if ("html" in r) stat.ok++;
  else failures.push({ source: f.source, raw: f.raw, error: r.error });
  bySource.set(f.source, stat);
}

const total = [...bySource.values()].reduce((a, s) => ({ ok: a.ok + s.ok, total: a.total + s.total }), { ok: 0, total: 0 });
const pct = (s: { ok: number; total: number }) => (s.total ? ((100 * s.ok) / s.total).toFixed(1) : "—");
const lines: string[] = [];
lines.push(`# Отрисовка формул ядра знаний KaTeX`, "", `Всего формул: ${total.total}, без ошибки: ${total.ok} (${pct(total)} %).`, "");
lines.push("| Источник | Формул | Без ошибки | Доля |", "|---|---:|---:|---:|");
for (const [source, s] of [...bySource.entries()].sort((a, b) => b[1].total - a[1].total)) lines.push(`| ${source.replace(/\|/g, "/")} | ${s.total} | ${s.ok} | ${pct(s)} % |`);
const plain = [...seen.entries()].filter(([name]) => !bySource.has(name));
if (plain.length) {
  lines.push("", "Источники без формул в разметке (текст без разделителей, например OCR-сканы, показан как есть):", "");
  for (const [name, n] of plain) lines.push(`- ${name.replace(/\|/g, "/")}: фрагментов ${n}, формул 0`);
}
lines.push("", "## Неудачи", "");
if (!failures.length) lines.push("Нет.");
for (const f of failures) lines.push(`- ${f.source}: \`${f.raw.replace(/`/g, "'").slice(0, 300)}\` — ${f.error.replace(/\n/g, " ").slice(0, 200)}`);
const report = lines.join("\n");
console.log(report);
if (reportPath) writeFileSync(reportPath, report + "\n");
