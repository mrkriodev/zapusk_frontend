/** Границы нарисованного на листе и рамка «Вписать»: лист сервера бывает шире чертежа (дальние объекты, пустое поле). */

export type Box = [number, number, number, number];

/** Длинная сторона растра для поиска границ, px — хватает, чтобы не потерять тонкую линию рамки */
const SCAN = 800;

/**
 * Границы нарисованного (в единицах листа): картинку листа рисуем в небольшой canvas и ищем пиксели,
 * отличные от фона (цвет угла). Картинка — уже загруженный blob: URL, поэтому canvas не «грязный».
 * Пусто или ошибка — null: тогда вписываем по рамкам или весь лист.
 */
export async function drawnBounds(url: string, width: number, height: number): Promise<Box | null> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = SCAN / Math.max(width, height);
  const w = Math.max(1, Math.round(width * k));
  const h = Math.max(1, Math.round(height * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const [r0, g0, b0, a0] = [px[0], px[1], px[2], px[3]];
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const diff = Math.abs(px[i] - r0) + Math.abs(px[i + 1] - g0) + Math.abs(px[i + 2] - b0) + Math.abs(px[i + 3] - a0);
      if (diff < 48) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return [x0 / k, y0 / k, (x1 + 1) / k, (y1 + 1) / k];
}

/** Что вписывать: нарисованное и рамки значений вместе, с полем 5 % — в пределах листа. Нечего — null (весь лист). */
export function contentBox(drawn: Box | null, frames: Box[], width: number, height: number): Box | null {
  const all = [...(drawn ? [drawn] : []), ...frames];
  if (!all.length) return null;
  let [x0, y0, x1, y1] = all[0];
  for (const b of all) {
    x0 = Math.min(x0, b[0]);
    y0 = Math.min(y0, b[1]);
    x1 = Math.max(x1, b[2]);
    y1 = Math.max(y1, b[3]);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.05;
  return [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(width, x1 + pad), Math.min(height, y1 + pad)];
}
