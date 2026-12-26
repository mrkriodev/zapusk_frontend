/**
 * Юнит-проверки разбора формул ядра знаний (src/math/mathParse.ts) и того, что нормализованный TeX рисует KaTeX.
 * Запуск: npx jiti e2e/math_parse_check.mts
 */
import katex from "katex";
import { plainText, splitMath, type MathSegment } from "../src/math/mathParse";
import { collectMacros, extractMacros } from "../src/math/texMacros";
import { normalizeTex } from "../src/math/texNormalize";

let failed = 0;
let passed = 0;
const short = (segs: MathSegment[]) => segs.map((s) => (s.type === "math" ? `${s.display ? "D" : "M"}[${s.tex}]` : s.type === "code" ? `C[${s.value}]` : `T[${s.value}]`)).join(" ");

function parse(name: string, input: string, expected: string) {
  const got = short(splitMath(input));
  if (got === expected) passed++;
  else { failed++; console.log(`FAIL parse ${name}\n  input:    ${JSON.stringify(input)}\n  expected: ${expected}\n  got:      ${got}`); }
}

/** Что видит читатель без KaTeX: текст без формул и подмена, пока грузится чанк (Д10: «\\$7» → «$7») */
function plain(name: string, input: string, expected: string) {
  const got = plainText(splitMath(input));
  if (got === expected) passed++;
  else { failed++; console.log(`FAIL plain ${name}\n  input:    ${JSON.stringify(input)}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
}

function norm(name: string, input: string, expected: string) {
  const got = normalizeTex(input);
  if (got === expected) passed++;
  else { failed++; console.log(`FAIL norm ${name}\n  input:    ${JSON.stringify(input)}\n  expected: ${JSON.stringify(expected)}\n  got:      ${JSON.stringify(got)}`); }
}

function renders(name: string, tex: string, display = false, macros: Record<string, string> = {}) {
  try {
    katex.renderToString(normalizeTex(tex), { displayMode: display, throwOnError: true, trust: false, strict: "ignore", macros: { ...macros } });
    passed++;
  } catch (e) {
    failed++;
    console.log(`FAIL render ${name}: ${JSON.stringify(tex)} → ${(e as Error).message}`);
  }
}

// ---------- Разделители ----------
parse("пуассон из скриншота", "Коэффициент Пуассона ($\\mu$) — это", "T[Коэффициент Пуассона (] M[\\mu] T[) — это]");
parse("выносная $$", "Формула: $$q = h (T_{aw} - T_{wg})$$ где", "T[Формула: ] D[q = h (T_{aw} - T_{wg})] T[ где]");
parse("\\( \\)", "скорость \\(v = \\sqrt{2gh}\\) равна", "T[скорость ] M[v = \\sqrt{2gh}] T[ равна]");
parse("\\[ \\]", "итог \\[\\frac{a}{b}\\] ok", "T[итог ] D[\\frac{a}{b}] T[ ok]");
parse("equation", "см. \\begin{equation}E = mc^2\\end{equation} далее", "T[см. ] D[\\begin{equation}E = mc^2\\end{equation}] T[ далее]");
parse("align*", "\\begin{align*}a &= b\\\\ c &= d\\end{align*}", "D[\\begin{align*}a &= b\\\\ c &= d\\end{align*}]");
parse("вложенные окружения", "\\begin{equation}\\begin{aligned}a&=1\\end{aligned}\\end{equation}", "D[\\begin{equation}\\begin{aligned}a&=1\\end{aligned}\\end{equation}]");
parse("незнакомое окружение — текст", "\\begin{tabular}{c}x\\end{tabular}", "T[\\begin{tabular}{c}x\\end{tabular}]");
parse("деньги $5", "стоит $5 в месяц", "T[стоит $5 в месяц]");
parse("деньги 5 $", "стоит 5 $ в месяц", "T[стоит 5 $ в месяц]");
parse("деньги $5 и $10", "от $5 и до $10", "T[от $5 и до $10]");
parse("деньги $5,$10", "цены $5,$10 и $20", "T[цены $5,$10 и $20]");
parse("деньги $100–$200", "диапазон $100–$200", "T[диапазон $100–$200]");
parse("цена с центами", "всего $19.99 за всё", "T[всего $19.99 за всё]");
parse("экранированный \\$", "цена \\$5 и \\$10", "T[цена $5 и $10]");
parse("экранированный внутри формулы", "$a\\$b$", "M[a\\$b]");
parse("незакрытый $", "начало $x + y без конца", "T[начало $x + y без конца]");
parse("незакрытый $$", "начало $$x + y", "T[начало $$x + y]");
parse("незакрытый \\(", "начало \\(x + y", "T[начало \\(x + y]");
parse("незакрытое окружение", "\\begin{equation} x = 1", "T[\\begin{equation} x = 1]");
parse("пустая формула", "$$ $$ и $ $", "T[$$ $$ и $ $]");
parse("пробел перед закрывающим", "$a $b$", "T[$a ] M[b]");
parse("через пустую строку нельзя", "$a\n\nb$", "T[$a\n\nb$]");
parse("перенос строки внутри можно", "$a +\nb$", "M[a +\nb]");
parse("код `…` не трогаем", "переменная `$HOME` и $x$", "T[переменная ] C[`$HOME`] T[ и ] M[x]");
parse("код ``` ```", "```\nprice = $5 + $x$\n```", "C[```\nprice = $5 + $x$\n```]");
parse("незакрытый ` — текст", "кавычка ` и $x$", "T[кавычка ` и ] M[x]");
parse("кириллица", "Напряжение $\\sigma_{\\text{экв}} = 120\\,\\mathrm{МПа}$ допустимо", "T[Напряжение ] M[\\sigma_{\\text{экв}} = 120\\,\\mathrm{МПа}] T[ допустимо]");
parse("ссылки [1] сохраняются", "как показано [1], $E$ [2]", "T[как показано [1], ] M[E] T[ [2]]");
parse("две формулы подряд", "$a$$b$", "T[$a$$b$]");
parse("формула в конце", "итого $x^2$", "T[итого ] M[x^2]");
parse("цифра после закрывающего", "$x$5", "T[$x$5]");
parse("OCR без разделителей", "Twg = 0.026/D0.2 (mu0.2 Cp/Pr0.6)(Pc0.8)", "T[Twg = 0.026/D0.2 (mu0.2 Cp/Pr0.6)(Pc0.8)]");
parse("OCR дробь по строкам", "h =\n0.026\n----\nD0.2", "T[h =\n0.026\n----\nD0.2]");
parse("одиночный $ в коде shell", "запустите `echo $PATH`", "T[запустите ] C[`echo $PATH`]");
parse("проценты и доллар", "рост 5% и $3", "T[рост 5% и $3]");
parse("обратная косая вне формулы", "путь C:\\temp и $x$", "T[путь C:\\temp и ] M[x]");
parse("\\[ в тексте без закрытия", "массив \\[ пустой", "T[массив \\[ пустой]");
parse("Бартц $$", "$$h_g = \\left[\\frac{0.026}{D_t^{0.2}}\\left(\\frac{\\mu^{0.2} c_p}{Pr^{0.6}}\\right)\\right]$$", "D[h_g = \\left[\\frac{0.026}{D_t^{0.2}}\\left(\\frac{\\mu^{0.2} c_p}{Pr^{0.6}}\\right)\\right]]");

// ---------- Нормализация ----------
norm("минус", "a − b", "a - b");
norm("степени", "x² + y³", "x^{2} + y^{3}");
norm("точка над m", "ṁ = ρ v A", "\\dot{m} = ρ v A");
norm("cdot", "a·b", "a\\cdot b");
norm("approx", "x ≈ 1", "x \\approx  1");
norm("корень", "√2 + √{x}", "\\sqrt{2} + \\sqrt{x}");
norm("градус", "20°", "20^\\circ ");
norm("bm", "\\bm{u}", "\\boldsymbol{u}");
norm("mathbbm", "\\mathbbm{R}", "\\mathbb{R}");
norm("eqnarray", "\\begin{eqnarray}a &=& b\\end{eqnarray}", "\\begin{aligned}a &= b\\end{aligned}");
norm("si", "\\si{\\mega\\pascal}", "\\mathrm{MPa}");
norm("SI", "\\SI{5}{\\kilo\\watt}", "5\\,\\mathrm{kW}");
norm("десятичная запятая", "\\mu = 0,3", "\\mu = 0{,}3");
norm("кириллица в индексе {}", "T_{ст}", "T_{\\text{ст}}");
norm("кириллица в индексе без {}", "\\alpha_г", "\\alpha_{\\text{г}}");
norm("кириллица смешанная", "T_{w,ст}", "T_{w,\\text{ст}}");
norm("уже в \\text — не трогаем", "T_{\\text{ст}}", "T_{\\text{ст}}");
norm("процент", "\\eta = 95%", "\\eta = 95\\%");
norm("экранированный процент", "95\\%", "95\\%");
norm("единицы без пробела — как есть", "q=5MW/m2", "q=5MW/m2");

// ---------- Макросы ----------
{
  const m = extractMacros("\\newcommand{\\Rey}{\\mathrm{Re}} \\def\\vv#1{\\mathbf{#1}} a = \\Rey");
  if (m.macros["\\Rey"] === "\\mathrm{Re}" && m.macros["\\vv"] === "\\mathbf{#1}" && m.tex.trim() === "a = \\Rey") passed++;
  else { failed++; console.log("FAIL macros extract", m); }
  const all = collectMacros(["$\\newcommand{\\Nu}{\\mathrm{Nu}}$ текст", "$$\\Nu = 0.023$$"]);
  if (all["\\Nu"] === "\\mathrm{Nu}") passed++; else { failed++; console.log("FAIL macros collect", all); }
  renders("макрос беседы", "\\Nu = 0.023 \\Rey^{0.8}", false, { "\\Nu": "\\mathrm{Nu}", "\\Rey": "\\mathrm{Re}" });
}

// ---------- KaTeX рисует ----------
renders("греческие", "\\alpha + \\beta = \\gamma");
renders("индексы", "T_{wg}, \\dot m");
renders("дробь", "\\frac{p_0}{p} = \\left(1 + \\frac{\\gamma - 1}{2} M^2\\right)^{\\frac{\\gamma}{\\gamma - 1}}", true);
renders("единицы кириллицей", "\\sigma = 120\\,\\mathrm{МПа}");
renders("кириллица в \\text", "\\Delta p_{\\text{тр}} = \\lambda \\frac{l}{d}\\frac{\\rho v^2}{2}");
renders("кириллица в индексе после нормализации", "T_{ст} + \\alpha_г");
renders("align", "\\begin{align}a &= b \\\\ c &= d\\end{align}", true);
renders("split в equation", "\\begin{equation}\\begin{split}a &= b\\\\ &= c\\end{split}\\end{equation}", true);
renders("cases", "f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & x \\le 0 \\end{cases}");
renders("eqnarray", "\\begin{eqnarray}a &=& b \\\\ c &\\le& d\\end{eqnarray}", true);
plain("\\$ без формул", "стоит \\$7 в месяц", "стоит $7 в месяц");
plain("\\$ и $ без формул", "от \\$5 до $10", "от $5 до $10");
plain("\\$ рядом с формулой", "цена \\$7, а $x^2$ — формула", "цена $7, а $x^2$ — формула");
plain("\\$ внутри формулы не трогаем", "$a\\$b$ и \\$3", "$a\\$b$ и $3");
plain("\\$ в коде не трогаем", "`echo \\$HOME` и \\$2", "`echo \\$HOME` и $2");
plain("прочие команды как есть", "путь C:\\new \\$1", "путь C:\\new $1");
renders("rm и it", "{\\rm Re} = {\\it u} L / \\nu");
renders("boldsymbol", "\\bm{\\sigma} = \\boldsymbol{\\varepsilon}");
renders("siunitx", "p = \\SI{5}{\\mega\\pascal}");
renders("процент", "\\eta = 95% от идеала");
renders("unicode", "ṁ = ρ·v·A ≈ 2 кг/с, T = 300°, x² − 1, √2");

if (failed) { console.log(`\n${failed} FAILED, ${passed} passed`); process.exit(1); }
console.log(`ok: ${passed} checks passed`);
