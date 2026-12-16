// D2: единицы паспорта на языке сайта. Читатели отдают то коды («kg», «mm3», «g/cm3», «deg»), то русские обозначения
// из текста чертежа («МПа», «мкм», «г/см3»). Сначала приводим к русскому обозначению ГОСТ 8.417, затем — к языку.
// Таблица своя, а не общий словарь: там zh «кг» → «kg» (Лаборатория), а в паспорте детали по-китайски — «千克».
// Без импортов i18n — проверяется в node (e2e/passport_units_check.mts).

type Lang = "ru" | "en" | "zh";

/** Код или вариант написания → русское обозначение */
const TO_RU: Record<string, string> = {
  mm: "мм", cm: "см", m: "м", um: "мкм", "µm": "мкм", "μm": "мкм", micron: "мкм", inch: "дюйм", in: "дюйм",
  mm2: "мм²", "mm^2": "мм²", "mm²": "мм²", мм2: "мм²", mm3: "мм³", "mm^3": "мм³", "mm³": "мм³", мм3: "мм³",
  g: "г", kg: "кг", t: "т",
  "kg/m3": "кг/м³", "kg/m^3": "кг/м³", "kg/m³": "кг/м³", "кг/м3": "кг/м³",
  "g/cm3": "г/см³", "g/cm^3": "г/см³", "g/cm³": "г/см³", "г/см3": "г/см³",
  Pa: "Па", kPa: "кПа", MPa: "МПа", GPa: "ГПа", "N/mm2": "Н/мм²", "N/mm²": "Н/мм²", "Н/мм2": "Н/мм²",
  N: "Н", kN: "кН", "N·m": "Н·м", "N*m": "Н·м", Nm: "Н·м",
  deg: "°", "°": "°", rad: "рад",
  s: "с", min: "мин", h: "ч", K: "К", C: "°C", "°C": "°C", "%": "%",
};

/** Русское обозначение → en, zh */
const FROM_RU: Record<string, [en: string, zh: string]> = {
  мм: ["mm", "毫米"], см: ["cm", "厘米"], м: ["m", "米"], мкм: ["µm", "微米"], дюйм: ["in", "英寸"],
  "мм²": ["mm²", "平方毫米"], "мм³": ["mm³", "立方毫米"],
  г: ["g", "克"], кг: ["kg", "千克"], т: ["t", "吨"],
  "кг/м³": ["kg/m³", "千克/立方米"], "г/см³": ["g/cm³", "克/立方厘米"],
  Па: ["Pa", "帕"], кПа: ["kPa", "千帕"], МПа: ["MPa", "兆帕"], ГПа: ["GPa", "吉帕"], "Н/мм²": ["N/mm²", "牛/平方毫米"],
  Н: ["N", "牛"], кН: ["kN", "千牛"], "Н·м": ["N·m", "牛·米"],
  "°": ["°", "°"], рад: ["rad", "弧度"], с: ["s", "秒"], мин: ["min", "分"], ч: ["h", "时"], К: ["K", "K"], "°C": ["°C", "°C"], "%": ["%", "%"],
};

function canonical(unit: string): string | null {
  const u = unit.trim();
  if (FROM_RU[u]) return u;
  return TO_RU[u] ?? TO_RU[u.toLowerCase()] ?? null;
}

/** Обозначение для показа: «kg» → «кг» (ru), «kg» (en), «千克» (zh). Неизвестная единица (HRC, «шт.») — как в файле. */
export function passportUnit(unit: string | null | undefined, lang: Lang): string {
  if (!unit || unit.trim() === "1" || unit.trim() === "-") return "";
  const ru = canonical(unit);
  if (!ru) return unit.trim();
  return lang === "ru" ? ru : FROM_RU[ru][lang === "en" ? 0 : 1];
}

/** Единица из поля «Исправить» → для сервера. Пользователь видит и правит обозначение на своём языке;
 *  если он его не менял (или ввёл то же другим написанием) — отдаём исходный код читателя, иначе — как ввёл.
 *  Пустое поле — null (безразмерное значение): "" сервер понимает как единицу и теряет si_value (ревью #282). */
export function unitForServer(typed: string, original: string | null, lang: Lang): string | null {
  const text = typed.trim();
  if (!text) return null;
  if (original && passportUnit(original, lang) === passportUnit(text, lang)) return original;
  for (const [ru, [en, zh]] of Object.entries(FROM_RU)) {
    if (text === ru || text === en || text === zh) {
      const code = Object.entries(TO_RU).find(([k, v]) => v === ru && /^[\x20-\x7e°µ%]+$/.test(k))?.[0];
      return code ?? ru;
    }
  }
  return text;
}

/** Число на языке сайта: ru — десятичная запятая (ГОСТ 2.307), en/zh — точка */
export function passportNumber(text: string, lang: Lang): string {
  return lang === "ru" ? text.replace(/(\d)\.(\d)/g, "$1,$2") : text.replace(/(\d),(\d)/g, "$1.$2");
}
