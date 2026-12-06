// Калькуляторы справочника без браузера: npx jiti e2e/spravochnik_calc_check.mts
// Значения — из блоков «Проверка расчёта» черновиков 01–04 (пересчёт на Python 3, 06.12.2026);
// на страницы эти блоки не выводятся, здесь они проверяют код калькуляторов.
import { checkDeflection, sp20Limit } from "../src/spravochnik/calc/deflection.ts";
import { ibeamByNo } from "../src/spravochnik/calc/ibeams.ts";
import { colebrook, pipeLoss, PA_PER_M_WATER, WATER_20 } from "../src/spravochnik/calc/pipe.ts";
import { sectionProps, validateShape } from "../src/spravochnik/calc/section.ts";
import { checkStrength, ibeamSection, maxForces, nearestIBeam, rsFromRy } from "../src/spravochnik/calc/strength.ts";

let checks = 0;
/** Совпадение с выводом Python, округлённым до digits знаков */
function round(name: string, got: number, want: number, digits: number) {
  checks++;
  const r = Number(got.toFixed(digits));
  if (Math.abs(r - want) > 1e-9) throw new Error(`${name}: ${got} → ${r}, ожидалось ${want}`);
}
function eq<T>(name: string, got: T, want: T) {
  checks++;
  if (got !== want) throw new Error(`${name}: ${String(got)}, ожидалось ${String(want)}`);
}

// 01. Прогиб: двутавр 20, Ix = 1840 см⁴, E = 206 ГПа
const i20 = ibeamByNo("20")!;
eq("двутавр 20: Ix", i20.Ix, 1840);
const fq = checkDeflection({ scheme: "simple", load: "q", value: 10, L: 4, E: 206, I: 1840 }, { kind: "sp20" });
round("f(q), мм", fq.f, 8.79, 2);
round("L/f(q)", fq.n, 455, 0);
round("fu(4 м) по СП 20, мм", fq.fu!, 23.3, 1);
round("запас fu/f", fq.fu! / fq.f, 2.65, 2);
eq("f(q) проходит", fq.ok, true);
round("f(P), мм", checkDeflection({ scheme: "simple", load: "P", value: 20, L: 4, E: 206, I: 1840 }, { kind: "ratio", n: 200 }).f, 7.04, 2);
round("f(консоль P), мм", checkDeflection({ scheme: "cantilever", load: "P", value: 5, L: 2, E: 206, I: 1840 }, { kind: "ratio", n: 200 }).f, 3.52, 2);
const cq = checkDeflection({ scheme: "cantilever", load: "q", value: 10, L: 4, E: 206, I: 1840 }, { kind: "ratio", n: 200 }).f;
round("консоль q / шарнирная q", cq / fq.f, 9.6, 1);
round("Ix/Iy двутавра 20", i20.Ix / i20.Iy, 16, 0);
eq("СП 20 выше 6 м не приводится", sp20Limit(7), null);

// 02. Прочность: двутавр 20, q = 10 кН/м, L = 4 м, С245 (Ry = 240 МПа), γc = 1
const F = maxForces("simple", "q", 10, 4);
round("M, кН·м", F.M, 20, 1);
round("Q, кН", F.Q, 20, 1);
const st = checkStrength(F, ibeamSection(i20), 240, 1);
round("σ, МПа", st.sigma, 108.7, 1);
round("использование по (41)", st.k41, 0.45, 2);
round("τ, МПа", st.tau, 21.7, 1);
round("Rs, МПа", rsFromRy(240), 139, 0);
round("использование по (42)", st.k42, 0.16, 2);
eq("прочность обеспечена", st.ok, true);
const F25 = maxForces("simple", "q", 25, 4);
round("Wтреб при q = 25 кН/м, см³", checkStrength(F25, ibeamSection(i20), 240, 1).Wreq, 208.3, 1);
eq("ближайший двутавр при q = 25 кН/м", nearestIBeam(F25, 240, 1)?.no, "22");

// 03. Трубопровод: вода 20 °C, d = 50 мм, L = 100 м, Q = 5 м³/ч, Δ = 0,05 мм; местные: 4 отвода по 0,3 и задвижка 0,5
const pipe = pipeLoss({ ...WATER_20, d: 50, L: 100, roughness: 0.05, Q: 5, zetaSum: 4 * 0.3 + 0.5 });
round("v, м/с", pipe.v, 0.707, 3);
round("Re", pipe.Re, 35248, 0);
eq("режим", pipe.regime, "turbulent");
round("λ по Колбруку", pipe.lambda, 0.0253, 4);
round("Δp трения, кПа", pipe.dpFriction / 1e3, 12.63, 2);
round("напор, м", pipe.dpFriction / PA_PER_M_WATER / (WATER_20.rho / 1000), 1.29, 2);
round("Δp местные, кПа", pipe.dpLocal / 1e3, 0.42, 2);
round("Δp итого, кПа", pipe.dp / 1e3, 13.06, 2);
eq("ламинарный режим", pipeLoss({ ...WATER_20, d: 10, L: 1, roughness: 0.05, v: 0.1, zetaSum: 0 }).regime, "laminar");
round("ламинарный λ = 64/Re", pipeLoss({ ...WATER_20, d: 10, L: 1, roughness: 0.05, v: 0.1, zetaSum: 0 }).lambda, Number((64 / (0.1 * 0.01 / WATER_20.nu)).toFixed(6)), 6);
eq("Колбрук сходится", colebrook(35248, 0.001).iterations < 100, true);

// 04. Момент инерции
const rect = sectionProps({ kind: "rect", b: 100, h: 200 });
round("прямоугольник 100×200: Ix, см⁴", rect.Ix / 1e4, 6667, 0);
round("прямоугольник 100×200: Wx, см³", rect.Wx / 1e3, 667, 0);
round("круг d = 50: I, см⁴", sectionProps({ kind: "circle", d: 50 }).Ix / 1e4, 30.68, 2);
round("круг d = 50: W, см³", sectionProps({ kind: "circle", d: 50 }).Wx / 1e3, 12.27, 2);
const tube = sectionProps({ kind: "tube", D: 57, t: 3.5 });
round("труба 57×3,5: I, см⁴", tube.Ix / 1e4, 21.14, 2);
round("труба 57×3,5: W, см³", tube.Wx / 1e3, 7.42, 2);
const ib = sectionProps({ kind: "ibeam", h: 200, b: 100, s: 5.2, t: 8.4 });
round("двутавр 20 упрощённо: I, см⁴", ib.Ix / 1e4, 1809, 0);
round("расхождение с ГОСТ 8239, %", ((ib.Ix / 1e4 - 1840) / 1840) * 100, -1.7, 1);
round("прямоугольник плашмя: Ix, см⁴", sectionProps({ kind: "rect", b: 200, h: 100 }).Ix / 1e4, 1667, 0);
eq("толщина стенки трубы ≥ D/2 — ошибка", validateShape({ kind: "tube", D: 57, t: 30 }) !== null, true);

console.log(`spravochnik_calc_check: ok, проверок ${checks}`);
