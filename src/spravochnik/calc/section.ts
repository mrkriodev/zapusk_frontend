/**
 * Геометрические характеристики сечений (мм): площадь, центр тяжести, моменты инерции Ix, Iy относительно
 * центральных осей, моменты сопротивления, радиусы инерции, полярный момент (круг и труба), масса метра.
 * Ось x горизонтальна, h — размер по вертикали.
 */
export type Shape =
  | { kind: "rect"; b: number; h: number }
  | { kind: "circle"; d: number }
  | { kind: "tube"; D: number; t: number }
  | { kind: "rectTube"; B: number; H: number; t: number }
  /** Двутавр по размерам: три прямоугольника (полки t, стенка s), без уклона полок и скруглений */
  | { kind: "ibeam"; h: number; b: number; s: number; t: number };

export type SectionResult = {
  A: number;
  /** Центр тяжести от левого нижнего угла габарита, мм */
  cx: number;
  cy: number;
  Ix: number;
  Iy: number;
  Wx: number;
  Wy: number;
  ix: number;
  iy: number;
  /** Полярный момент инерции (круг, труба), мм⁴ */
  Ip?: number;
  /** Масса 1 м при плотности rho, кг/м */
  mass: number;
  width: number;
  height: number;
};

export const STEEL_DENSITY = 7850;

/** Ошибка исходных данных или null */
export function validateShape(s: Shape): string | null {
  const pos = (...v: number[]) => v.every((x) => Number.isFinite(x) && x > 0);
  switch (s.kind) {
    case "rect": return pos(s.b, s.h) ? null : "Размеры должны быть больше нуля";
    case "circle": return pos(s.d) ? null : "Диаметр должен быть больше нуля";
    case "tube": return !pos(s.D, s.t) ? "Размеры должны быть больше нуля" : s.t >= s.D / 2 ? "Толщина стенки должна быть меньше D/2" : null;
    case "rectTube": return !pos(s.B, s.H, s.t) ? "Размеры должны быть больше нуля" : s.t >= Math.min(s.B, s.H) / 2 ? "Толщина стенки должна быть меньше половины меньшей стороны" : null;
    case "ibeam": return !pos(s.h, s.b, s.s, s.t) ? "Размеры должны быть больше нуля" : 2 * s.t >= s.h ? "Две полки толще высоты сечения" : s.s >= s.b ? "Стенка шире полки" : null;
  }
}

/** Прямоугольник со своей осью: Ix = bh³/12, Iy = hb³/12 */
const rectI = (b: number, h: number) => ({ A: b * h, Ix: (b * h ** 3) / 12, Iy: (h * b ** 3) / 12 });

export function sectionProps(s: Shape, rho = STEEL_DENSITY): SectionResult {
  let A: number, Ix: number, Iy: number, width: number, height: number, Ip: number | undefined;
  switch (s.kind) {
    case "rect":
      ({ A, Ix, Iy } = rectI(s.b, s.h));
      width = s.b; height = s.h;
      break;
    case "circle":
      A = (Math.PI * s.d ** 2) / 4; Ix = Iy = (Math.PI * s.d ** 4) / 64; Ip = 2 * Ix;
      width = height = s.d;
      break;
    case "tube": {
      const d = s.D - 2 * s.t;
      A = (Math.PI * (s.D ** 2 - d ** 2)) / 4; Ix = Iy = (Math.PI * (s.D ** 4 - d ** 4)) / 64; Ip = 2 * Ix;
      width = height = s.D;
      break;
    }
    case "rectTube": {
      const outer = rectI(s.B, s.H);
      const inner = rectI(s.B - 2 * s.t, s.H - 2 * s.t);
      A = outer.A - inner.A; Ix = outer.Ix - inner.Ix; Iy = outer.Iy - inner.Iy;
      width = s.B; height = s.H;
      break;
    }
    case "ibeam": {
      // Теорема Штейнера: собственный момент полки + A·a², a — расстояние от центра полки до оси x
      const flange = rectI(s.b, s.t);
      const web = rectI(s.s, s.h - 2 * s.t);
      const a = s.h / 2 - s.t / 2;
      A = 2 * flange.A + web.A;
      Ix = 2 * (flange.Ix + flange.A * a * a) + web.Ix;
      Iy = 2 * flange.Iy + web.Iy;
      width = s.b; height = s.h;
      break;
    }
  }
  return {
    A, cx: width / 2, cy: height / 2, Ix, Iy, Wx: Ix / (height / 2), Wy: Iy / (width / 2),
    ix: Math.sqrt(Ix / A), iy: Math.sqrt(Iy / A), Ip, mass: (A * 1e-6) * rho, width, height,
  };
}
