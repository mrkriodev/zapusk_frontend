/** Разделы справочника: адрес /spravochnik/<id>/<slug>. Порядок — порядок на главной справочника. */
export const SECTIONS = [
  { id: "raschety", title: "Расчёты и калькуляторы", short: "Расчёты", description: "Калькуляторы прогиба, прочности, потерь давления и момента инерции с формулами и примерами." },
  { id: "svoystva", title: "Свойства и параметры", short: "Свойства", description: "Модуль Юнга, коэффициент Пуассона, предел текучести, плотность, число Рейнольдса." },
  { id: "formuly", title: "Законы и формулы", short: "Формулы", description: "Уравнение Бернулли и уравнение состояния идеального газа: смысл, границы применимости, примеры." },
  { id: "materialy", title: "Материалы", short: "Материалы", description: "Марки сталей и сплавов: состав, механические и физические свойства, ГОСТ, аналоги." },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

export const sectionById = (id: string | undefined) => SECTIONS.find((s) => s.id === id);
