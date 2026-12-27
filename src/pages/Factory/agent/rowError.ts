import { t } from "../../../i18n/i18n";

/* Ошибки разбора шаблонов XLSX приходят с сервера русским текстом без кода.
   Здесь — перевод по известным формам и подписи столбцов вместо служебных ключей. */

/** Служебные коды → подписи столбцов шаблона */
const CODE_LABEL: Record<string, string> = {
  min_wall_mm: "Мин. стенка, мм",
  min_hole_mm: "Мин. отверстие, мм",
  max_overhang_deg: "Макс. нависание, °",
  max_aspect: "Макс. соотношение сторон",
  max_mass_kg: "Макс. масса, кг",
  machine_hour: "Машино-час",
  per_cm3: "За см³",
  per_kg: "За кг",
  setup: "Подготовка",
  post: "Постобработка",
  inspection: "Контроль",
  delivery_zone: "Доставка (зона)",
  rush: "Срочность, %",
};

const codeList = (s: string) =>
  s
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (CODE_LABEL[c] ? t(CODE_LABEL[c]) : c))
    .join("; ");

/** ««Слой, мкм»: нужно число» и подобные: имя поля — в кавычках-ёлочках */
const FIELD_FORMS: [RegExp, string][] = [
  [/^Укажите «(.+)»$/, "Укажите «{name}»"],
  [/^«(.+)»: нужно число$/, "«{name}»: нужно число"],
  [/^«(.+)»: число больше нуля$/, "«{name}»: число больше нуля"],
  [/^«(.+)»: недопустимое число$/, "«{name}»: недопустимое число"],
  [/^«(.+)»: код латиницей, например ti64$/, "«{name}»: код латиницей, например ti64"],
  [/^«(.+)»: неверный идентификатор$/, "«{name}»: неверный идентификатор"],
  [/^«(.+)»: дата ГГГГ-ММ-ДД$/, "«{name}»: дата ГГГГ-ММ-ДД"],
];

const FIXED: Record<string, string> = {
  "Камера: {x, y, z} в мм": "Камера: X, Y и Z в мм",
};

export function rowErrorText(message: string): string {
  const msg = message.trim();
  let m = /^Параметр ограничения: (.+)$/.exec(msg);
  if (m) return t("Параметр ограничения — один из: {list}", { list: codeList(m[1]) });
  m = /^Вид ставки: (.+)$/.exec(msg);
  if (m) return t("Вид ставки — один из: {list}", { list: codeList(m[1]) });
  m = /^«(.+)»: не длиннее (\d+) символов$/.exec(msg);
  if (m) return t("«{name}»: не длиннее {n} символов", { name: t(m[1]), n: m[2] });
  for (const [re, key] of FIELD_FORMS) {
    m = re.exec(msg);
    if (m) return t(key, { name: t(m[1]) });
  }
  return t(FIXED[msg] ?? msg);
}
