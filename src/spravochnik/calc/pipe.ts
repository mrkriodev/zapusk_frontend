/**
 * Потери давления в круглой трубе: Дарси — Вейсбах, λ = 64/Re (ламинарный режим) или Колбрук — Уайт
 * (турбулентный, итерации до |Δλ| < 1e-8). Местные потери Δp = Σζ · ρv²/2.
 */
export type Regime = "laminar" | "transition" | "turbulent";

export const WATER_20 = { rho: 998.2, nu: 1.0034e-6 };
/** 1 м вод. ст. = 9806,65 Па */
export const PA_PER_M_WATER = 9806.65;

export type PipeInput = {
  /** Плотность, кг/м³ */
  rho: number;
  /** Кинематическая вязкость, м²/с */
  nu: number;
  /** Внутренний диаметр, мм */
  d: number;
  /** Длина, м */
  L: number;
  /** Эквивалентная шероховатость, мм */
  roughness: number;
  /** Расход, м³/ч (если задан) */
  Q?: number;
  /** Скорость, м/с (если расход не задан) */
  v?: number;
  /** Сумма коэффициентов местных сопротивлений */
  zetaSum: number;
};

export function colebrook(Re: number, relRough: number): { lambda: number; iterations: number } {
  let lambda = 0.02;
  for (let i = 1; i <= 100; i++) {
    const next = (-2 * Math.log10(relRough / 3.7 + 2.51 / (Re * Math.sqrt(lambda)))) ** -2;
    if (Math.abs(next - lambda) < 1e-8) return { lambda: next, iterations: i };
    lambda = next;
  }
  return { lambda, iterations: 100 };
}

export type PipeResult = {
  v: number;
  Q: number;
  Re: number;
  regime: Regime;
  lambda: number;
  /** Потери на трение, Па */
  dpFriction: number;
  /** Местные потери, Па */
  dpLocal: number;
  dp: number;
  /** Потери на метр, Па/м */
  perMeter: number;
};

export function pipeLoss(input: PipeInput): PipeResult {
  const d = input.d / 1e3;
  const area = (Math.PI * d * d) / 4;
  const v = input.Q !== undefined ? input.Q / 3600 / area : input.v ?? 0;
  const Q = v * area * 3600;
  const Re = (v * d) / input.nu;
  const regime: Regime = Re < 2300 ? "laminar" : Re < 4000 ? "transition" : "turbulent";
  const lambda = Re < 2300 ? 64 / Re : colebrook(Re, input.roughness / input.d).lambda;
  const dyn = (input.rho * v * v) / 2;
  const dpFriction = lambda * (input.L / d) * dyn;
  const dpLocal = input.zetaSum * dyn;
  return { v, Q, Re, regime, lambda, dpFriction, dpLocal, dp: dpFriction + dpLocal, perMeter: input.L > 0 ? dpFriction / input.L : 0 };
}
