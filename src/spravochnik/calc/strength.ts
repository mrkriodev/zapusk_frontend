/**
 * Проверка балки на прочность по СП 16.13330.2017, формулы (41) и (42), упругая стадия:
 * σ = M/W ≤ Ry·γc, τ = Q·S/(I·tw) ≤ Rs·γc, Rs = 0,58·Ry. Устойчивость, пластика и ослабления не учитываются.
 */
import type { LoadKind, Scheme } from "./deflection";
import { IBEAMS, type IBeam } from "./ibeams";

export type Forces = { M: number; Q: number };

/** Максимальные M (кН·м) и Q (кН) для схемы; value — q (кН/м) или P (кН), L — м */
export function maxForces(scheme: Scheme, load: LoadKind, value: number, L: number): Forces {
  if (scheme === "simple") return load === "q" ? { M: (value * L * L) / 8, Q: (value * L) / 2 } : { M: (value * L) / 4, Q: value / 2 };
  return load === "q" ? { M: (value * L * L) / 2, Q: value * L } : { M: value * L, Q: value };
}

export const FORCE_TEX: Record<Scheme, Record<LoadKind, { M: string; Q: string }>> = {
  simple: { q: { M: "\\dfrac{q L^2}{8}", Q: "\\dfrac{q L}{2}" }, P: { M: "\\dfrac{P L}{4}", Q: "\\dfrac{P}{2}" } },
  cantilever: { q: { M: "\\dfrac{q L^2}{2}", Q: "q L" }, P: { M: "P L", Q: "P" } },
};

/** Характеристики сечения: W, S — см³, I — см⁴, tw — мм */
export type SectionProps = { W: number; S: number; I: number; tw: number };

export const ibeamSection = (b: IBeam): SectionProps => ({ W: b.Wx, S: b.Sx, I: b.Ix, tw: b.s });

/** Прямоугольник b×h, мм: W = bh²/6, S = bh²/8, I = bh³/12, tw = b */
export function rectSection(b: number, h: number): SectionProps {
  return { W: (b * h * h) / 6 / 1e3, S: (b * h * h) / 8 / 1e3, I: (b * h ** 3) / 12 / 1e4, tw: b };
}

/** Труба D×t, мм: S половины кольца = (D³ − d³)/12, tw = 2t */
export function tubeSection(D: number, t: number): SectionProps {
  const d = D - 2 * t;
  const I = (Math.PI * (D ** 4 - d ** 4)) / 64;
  return { W: I / (D / 2) / 1e3, S: (D ** 3 - d ** 3) / 12 / 1e3, I: I / 1e4, tw: 2 * t };
}

export const rsFromRy = (Ry: number) => 0.58 * Ry;

export type StrengthResult = Forces & {
  sigma: number;
  tau: number;
  Rs: number;
  k41: number;
  k42: number;
  ok: boolean;
  /** Требуемый момент сопротивления, см³ */
  Wreq: number;
};

/** M — кН·м, Q — кН, Ry — МПа */
export function checkStrength(forces: Forces, sec: SectionProps, Ry: number, gammaC: number): StrengthResult {
  const sigma = (forces.M * 1e3) / (sec.W * 1e-6) / 1e6; // МПа
  const tau = (forces.Q * 1e3 * sec.S * 1e-6) / (sec.I * 1e-8 * sec.tw * 1e-3) / 1e6;
  const Rs = rsFromRy(Ry);
  const k41 = sigma / (Ry * gammaC);
  const k42 = tau / (Rs * gammaC);
  return { ...forces, sigma, tau, Rs, k41, k42, ok: k41 <= 1 && k42 <= 1, Wreq: (forces.M * 1e3) / (Ry * gammaC * 1e6) * 1e6 };
}

/** Ближайший двутавр ГОСТ 8239-89, проходящий по (41) и (42); null — не проходит даже №60 */
export function nearestIBeam(forces: Forces, Ry: number, gammaC: number): IBeam | null {
  return IBEAMS.find((b) => checkStrength(forces, ibeamSection(b), Ry, gammaC).ok) ?? null;
}
