/**
 * Прогиб балки постоянного сечения (упругая стадия, малые прогибы, сдвиг не учитывается).
 * Схемы: шарнирная балка с равномерной нагрузкой q или силой P в середине; консоль с q или силой P на конце.
 */
export type Scheme = "simple" | "cantilever";
export type LoadKind = "q" | "P";

export type DeflectionInput = {
  scheme: Scheme;
  load: LoadKind;
  /** q, кН/м, или P, кН */
  value: number;
  /** Пролёт (вылет консоли), м */
  L: number;
  /** Модуль упругости, ГПа */
  E: number;
  /** Момент инерции, см⁴ */
  I: number;
};

/** Коэффициент формулы f = c · F · L^k / (E I) для каждой схемы */
export const DEFLECTION_FORMULA: Record<Scheme, Record<LoadKind, { num: number; den: number; tex: string }>> = {
  simple: {
    q: { num: 5, den: 384, tex: "f = \\dfrac{5\\,q\\,L^4}{384\\,E\\,I}" },
    P: { num: 1, den: 48, tex: "f = \\dfrac{P\\,L^3}{48\\,E\\,I}" },
  },
  cantilever: {
    q: { num: 1, den: 8, tex: "f = \\dfrac{q\\,L^4}{8\\,E\\,I}" },
    P: { num: 1, den: 3, tex: "f = \\dfrac{P\\,L^3}{3\\,E\\,I}" },
  },
};

/** Прогиб, мм */
export function deflection({ scheme, load, value, L, E, I }: DeflectionInput): number {
  const { num, den } = DEFLECTION_FORMULA[scheme][load];
  const F = value * 1e3; // Н/м или Н
  const EI = E * 1e9 * I * 1e-8; // Н·м²
  const power = load === "q" ? 4 : 3;
  return ((num * F * L ** power) / (den * EI)) * 1e3;
}

export type Requirement = { kind: "ratio"; n: number } | { kind: "sp20" };

/**
 * Вертикальный предельный прогиб по СП 20.13330.2016, табл. Д.1 (балки перекрытий и покрытий, открытые для обзора):
 * L ≤ 1 м — L/120, L = 3 м — L/150, L = 6 м — L/200, промежуточные — линейная интерполяция по fu в мм.
 * Для L > 6 м значения на странице не приведены: null (выбрать требование вручную).
 */
export function sp20Limit(L: number): number | null {
  if (L <= 1) return (L / 120) * 1e3;
  if (L <= 3) return lerp(L, 1, 3, 1000 / 120, 3000 / 150);
  if (L <= 6) return lerp(L, 3, 6, 3000 / 150, 6000 / 200);
  return null;
}

const lerp = (x: number, x0: number, x1: number, y0: number, y1: number) => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);

/** Предельный прогиб, мм; null — требование не определено */
export function limitDeflection(req: Requirement, L: number): number | null {
  if (req.kind === "sp20") return sp20Limit(L);
  return req.n > 0 ? (L / req.n) * 1e3 : null;
}

export type DeflectionResult = {
  f: number;
  /** f как доля пролёта: L/n */
  n: number;
  fu: number | null;
  ratio: number | null;
  ok: boolean | null;
  /** f/L > 1/50 — вне допущения о малых прогибах */
  large: boolean;
};

export function checkDeflection(input: DeflectionInput, req: Requirement): DeflectionResult {
  const f = deflection(input);
  const fu = limitDeflection(req, input.L);
  const ratio = fu ? f / fu : null;
  return { f, n: (input.L * 1e3) / f, fu, ratio, ok: ratio === null ? null : ratio <= 1, large: f / (input.L * 1e3) > 1 / 50 };
}
