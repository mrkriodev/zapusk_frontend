import * as THREE from "three";

export type ColormapId = "viridis" | "rainbow" | "coolwarm";

type Stop = [number, string];

// Viridis — перцептивно равномерная, читается при дальтонизме и в ч/б печати (по умолчанию).
// Rainbow — привычная шкала МКЭ-постпроцессоров (синий → красный).
// Cool–warm (Moreland) — знакопеременные поля, ноль посередине.
const STOPS: Record<ColormapId, Stop[]> = {
  viridis: [
    [0, "#440154"], [0.125, "#472d7b"], [0.25, "#3b528b"], [0.375, "#2c728e"], [0.5, "#21918c"],
    [0.625, "#28ae80"], [0.75, "#5ec962"], [0.875, "#addc30"], [1, "#fde725"],
  ],
  rainbow: [
    [0, "#0000ff"], [0.25, "#00ffff"], [0.5, "#00ff00"], [0.75, "#ffff00"], [1, "#ff0000"],
  ],
  coolwarm: [
    [0, "#3b4cc0"], [0.25, "#8db0fe"], [0.5, "#dddddd"], [0.75, "#f49a7b"], [1, "#b40426"],
  ],
};

export const COLORMAPS: { id: ColormapId; label: string }[] = [
  { id: "viridis", label: "Viridis" },
  { id: "rainbow", label: "Радуга (МКЭ)" },
  { id: "coolwarm", label: "Холод–тепло ±" },
];

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();

/** Цвет шкалы в точке t ∈ [0, 1] (sRGB) */
export function sample(id: ColormapId, t: number, out = new THREE.Color()): THREE.Color {
  const stops = STOPS[id];
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < stops.length; i++) {
    const [p1, c1] = stops[i];
    if (x <= p1) {
      const [p0, c0] = stops[i - 1];
      const k = (x - p0) / (p1 - p0 || 1);
      return out.copy(tmp.set(c0)).lerp(tmp2.set(c1), k);
    }
  }
  return out.set(stops[stops.length - 1][1]);
}

/** CSS-градиент для легенды (снизу вверх при to="top") */
export function cssGradient(id: ColormapId, bands: number, to = "top"): string {
  const c = new THREE.Color();
  if (bands > 0) {
    const parts: string[] = [];
    for (let i = 0; i < bands; i++) {
      const hex = `#${sample(id, (i + 0.5) / bands, c).getHexString()}`;
      parts.push(`${hex} ${(i / bands) * 100}%`, `${hex} ${((i + 1) / bands) * 100}%`);
    }
    return `linear-gradient(to ${to}, ${parts.join(", ")})`;
  }
  const parts = Array.from({ length: 11 }, (_, i) => `#${sample(id, i / 10, c).getHexString()} ${i * 10}%`);
  return `linear-gradient(to ${to}, ${parts.join(", ")})`;
}

/** Ширина текстуры: 1 тексель «нет данных» + 256 цветов шкалы + 1 запасной */
const TEX_W = 258;
export const NO_DATA_COLOR = "#8a8f99";

/** Координата u для значения t ∈ [0, 1]; для «нет данных» (NaN) — серый тексель 0 */
export function uFor(t: number): number {
  if (!Number.isFinite(t)) return 0.5 / TEX_W;
  const x = Math.min(1, Math.max(0, t));
  return (1.5 + x * 255) / TEX_W;
}

/**
 * Текстура шкалы для раскраски по координате u: цвет считается в каждом пикселе,
 * поэтому границы ступеней остаются чёткими даже на крупных треугольниках.
 */
export function colormapTexture(id: ColormapId, bands: number): THREE.DataTexture {
  const data = new Uint8Array(TEX_W * 4);
  const c = new THREE.Color();
  const put = (i: number, hex: number) => {
    data[i * 4] = (hex >> 16) & 255;
    data[i * 4 + 1] = (hex >> 8) & 255;
    data[i * 4 + 2] = hex & 255;
    data[i * 4 + 3] = 255;
  };
  const gray = new THREE.Color(NO_DATA_COLOR).getHex();
  put(0, gray);
  for (let i = 0; i < 256; i++) {
    let t = i / 255;
    if (bands > 0) t = (Math.min(bands - 1, Math.floor(t * bands)) + 0.5) / bands;
    put(i + 1, sample(id, t, c).getHex()); // getHex — sRGB, как и пометка текстуры ниже
  }
  put(TEX_W - 1, sample(id, bands > 0 ? (bands - 0.5) / bands : 1, c).getHex());
  const tex = new THREE.DataTexture(data, TEX_W, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = bands > 0 ? THREE.NearestFilter : THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
