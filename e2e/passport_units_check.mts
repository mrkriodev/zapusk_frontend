// D2: единицы и числа технического паспорта на языке сайта, без браузера: npx jiti e2e/passport_units_check.mts
import { passportNumber, passportUnit, unitForServer } from "../src/userFiles/passport/passportUnits.ts";

const eq = (got: string | null, want: string | null, what: string) => { if (got !== want) throw new Error(`${what}: «${got}» != «${want}»`); };

// Коды читателей и русские обозначения из текста чертежа → ru / en / zh
const CASES: [string, string, string, string][] = [
  ["kg", "кг", "kg", "千克"], ["кг", "кг", "kg", "千克"], ["g", "г", "g", "克"],
  ["mm", "мм", "mm", "毫米"], ["мм", "мм", "mm", "毫米"], ["mm2", "мм²", "mm²", "平方毫米"], ["mm3", "мм³", "mm³", "立方毫米"],
  ["MPa", "МПа", "MPa", "兆帕"], ["МПа", "МПа", "MPa", "兆帕"], ["kPa", "кПа", "kPa", "千帕"],
  ["g/cm3", "г/см³", "g/cm³", "克/立方厘米"], ["г/см3", "г/см³", "g/cm³", "克/立方厘米"], ["г/см³", "г/см³", "g/cm³", "克/立方厘米"],
  ["kg/m3", "кг/м³", "kg/m³", "千克/立方米"], ["deg", "°", "°", "°"], ["мкм", "мкм", "µm", "微米"], ["um", "мкм", "µm", "微米"],
  ["N", "Н", "N", "牛"], ["kN", "кН", "kN", "千牛"],
  ["HRC", "HRC", "HRC", "HRC"], ["шт.", "шт.", "шт.", "шт."],
];
for (const [raw, ru, en, zh] of CASES) {
  eq(passportUnit(raw, "ru"), ru, `${raw} ru`);
  eq(passportUnit(raw, "en"), en, `${raw} en`);
  eq(passportUnit(raw, "zh"), zh, `${raw} zh`);
}
eq(passportUnit(null, "ru"), "", "null"); eq(passportUnit("1", "en"), "", "безразмерная");

// «Исправить»: не трогал единицу — уходит код читателя; ввёл другую — код, если знаем, иначе как ввёл
eq(unitForServer("кг", "kg", "ru"), "kg", "кг без изменений"); eq(unitForServer("千克", "kg", "zh"), "kg", "千克 без изменений");
eq(unitForServer("г", "kg", "ru"), "g", "кг → г"); eq(unitForServer("МПа", null, "ru"), "MPa", "МПа");
eq(unitForServer("г/см³", "g/cm3", "ru"), "g/cm3", "г/см³"); eq(unitForServer("HRC", null, "en"), "HRC", "HRC");
eq(unitForServer("", "kg", "ru"), null, "пусто — без единицы (null, не \"\")");
eq(unitForServer("", null, "en"), null, "безразмерное, поле пустое → null");
eq(unitForServer("   ", null, "zh"), null, "одни пробелы → null");

eq(passportNumber("20 ±0.1", "ru"), "20 ±0,1", "ru запятая"); eq(passportNumber("20 ±0,1", "en"), "20 ±0.1", "en точка");
eq(passportNumber("1.25", "zh"), "1.25", "zh");
console.log(`passport_units_check: ok (${CASES.length * 3} единиц)`);
