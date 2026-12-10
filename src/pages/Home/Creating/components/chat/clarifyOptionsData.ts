import { getLocale, t } from "../../../../../i18n/i18n";
import type { Material } from "../../../../../viewer/studio/props/materialsApi";
import type { ClarifyItem } from "./MessageItem";

/** Вариант чипа: `label` — подпись в списке, `send` — значение в строке «<поле>: <значение>» для /chat */
export type ClarifyOption = { label: string; send: string; hint?: string };

// Названия веществ, которые бэкенд знает как алиасы (agent/propellants.py); код — запасной вариант.
const PROPELLANTS: Record<string, { ru: string; send: string; code?: boolean }> = {
  Ethanol: { ru: "этанол", send: "этанол" },
  Kerosene: { ru: "керосин", send: "керосин" },
  Methane: { ru: "метан", send: "метан" },
  LH2: { ru: "водород", send: "водород", code: true },
  MMH: { ru: "ММГ", send: "MMH", code: true },
  UDMH: { ru: "НДМГ", send: "НДМГ", code: true },
  LOX: { ru: "жидкий кислород", send: "жидкий кислород", code: true },
  H2O2: { ru: "перекись водорода", send: "перекись водорода", code: true },
  N2O: { ru: "закись азота", send: "закись азота", code: true },
  NTO: { ru: "АТ", send: "NTO", code: true },
};

// T208: в параметрах CAD коды бывают в нижнем регистре (kerosene, lox) — ищем без учёта регистра
const PROPELLANT_CI = new Map(Object.entries(PROPELLANTS).map(([code, item]) => [code.toLowerCase(), item]));

/** Подпись компонента топлива из словаря Лаборатории: Kerosene → «керосин» (на языке сайта); неизвестный код — как есть. */
export function propellantLabel(code: string): string {
  const known = PROPELLANTS[code] ?? PROPELLANT_CI.get(code.trim().toLowerCase());
  return known ? t(known.ru) : code;
}

// Типичные значения числовых полей (T128): бэкенд их не отдаёт, это константы фронта.
const PRESETS: Record<string, { value: number; unit?: string }[]> = {
  Pc_MPa: [1, 2, 3, 5, 7].map((value) => ({ value, unit: "МПа" })),
  expansion_ratio: [4, 8, 10, 16, 25].map((value) => ({ value })),
  thrust_N: [
    { value: 100, unit: "Н" }, { value: 400, unit: "Н" },
    { value: 1, unit: "кН" }, { value: 5, unit: "кН" }, { value: 20, unit: "кН" },
  ],
};

const numberText = (value: number, locale: string) => value.toLocaleString(locale, { maximumFractionDigits: 3 });

/** Список вариантов для поля из «Нужно уточнить». Пустой список — только «Другое значение». */
export function clarifyOptions(item: ClarifyItem, materials?: Material[]): ClarifyOption[] {
  const preset = PRESETS[item.key];
  if (preset) {
    const locale = getLocale();
    return preset.map(({ value, unit }) => ({
      // В /chat уходит русская единица: её разбирает бэкенд при любом языке интерфейса
      send: unit ? `${String(value)} ${unit}` : String(value),
      label: unit ? `${numberText(value, locale)} ${t(unit)}` : numberText(value, locale),
    }));
  }
  const allowed = item.options ?? [];
  if (item.key === "material") {
    // Справочник материалов (GET /materials, как в «Свойствах» Студии): название сплава и плотность.
    // Генератор принимает только сплавы из каталога полей, поэтому список ограничен item.options.
    const byAlloy = new Map<string, Material>();
    for (const material of materials ?? []) {
      if (allowed.length && !allowed.includes(material.alloy)) continue;
      if (!byAlloy.has(material.alloy) || material.default_for_alloy) byAlloy.set(material.alloy, material);
    }
    const codes = allowed.length ? allowed : [...byAlloy.keys()];
    return codes.map((code) => {
      const material = byAlloy.get(code);
      return {
        send: code,
        label: material?.name ?? code,
        hint: material ? `${numberText(material.density_g_cm3, getLocale())} ${t("г/см³")}` : undefined,
      };
    });
  }
  if (item.key === "fuel" || item.key === "oxidizer") {
    return allowed.map((code) => {
      const known = PROPELLANTS[code];
      if (!known) return { send: code, label: code };
      return { send: known.send, label: t(known.ru), hint: known.code && t(known.ru) !== code ? code : undefined };
    });
  }
  return allowed.map((option) => ({ send: option, label: option }));
}
