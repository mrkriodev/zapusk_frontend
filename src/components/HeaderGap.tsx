/** Место под кнопки прозрачной шапки (08.12) для h1 по левому краю (Тарифы). Ставится первым внутри h1 на страницах, где h1
 *  поднят на уровень кнопок (с lg, без подписи раздела в шапке): float справа высотой с кнопки (h-10 = 40 px от верха h1 на
 *  14 px — ниже кнопок на 50 px), первые строки обходят его и под кнопки не заезжают; ниже кнопок строки идут на всю ширину.
 *  Ширина — ровно на сколько h1 заходит под кнопки (208 px = кнопки гостя 190 px + зазор), по ширине прокручиваемой области
 *  (100cqw, container-type у <main> задаёт Layout); на широком экране — 0. Заголовки по центру — HERO_CENTER_CLEAR,
 *  с кнопкой действия в шапке — HERO_BELOW_HEADER (src/components/pageLayout.ts). */
const WIDTH = {
  /** h1 max-w-4xl слева в колонке max-w-6xl (1152 px) по центру: Тарифы */
  "4xl-in-6xl": "w-[clamp(0px,calc(1104px_-_100cqw_+_max(0px,(100cqw_-_1152px)/2)),208px)]",
} as const;

export default function HeaderGap({ column = "4xl-in-6xl" }: { column?: keyof typeof WIDTH }) {
  return <span aria-hidden="true" data-header-gap className={`float-right hidden h-10 lg:group-data-[hdr=lift]/hdr:block ${WIDTH[column]}`} />;
}
