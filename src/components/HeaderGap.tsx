/** Место под кнопки прозрачной шапки (08.12). Ставится первым внутри h1 на страницах, где h1 поднят на уровень кнопок
 *  (с lg, без подписи раздела в шапке): float высотой с кнопки (h-10 = 40 px от верха h1 на 14 px — ниже кнопок на 50 px),
 *  первые строки заголовка его обходят и под кнопки не заезжают; ниже кнопок строки идут на всю ширину.
 *  Ширина — ровно на сколько колонка заходит под кнопки (208 px = кнопки гостя 190 px + зазор), по ширине прокручиваемой
 *  области (100cqw, у <main> container-type задаёт Layout): на широком экране колонка до кнопок не доходит — 0.
 *  center — заголовок по центру: такой же float слева, чтобы строка осталась по центру.
 *  Страницы с кнопкой действия в шапке (Моделплейс, Ядро знаний) вместо этого опускают h1 под кнопки — HERO_BELOW_HEADER. */
const WIDTH = {
  /** Колонка во всю ширину области (Лаборатория без чатов) */
  full: "w-52",
  /** Колонка max-w-4xl (896 px) по центру области: Фабрика, «Мои файлы» */
  "4xl": "w-[clamp(0px,calc(208px_-_(100cqw_-_896px)/2),208px)]",
  /** h1 max-w-4xl слева в колонке max-w-6xl (1152 px) по центру: Тарифы */
  "4xl-in-6xl": "w-[clamp(0px,calc(1104px_-_100cqw_+_max(0px,(100cqw_-_1152px)/2)),208px)]",
} as const;

export default function HeaderGap({ column = "full", center = false }: { column?: keyof typeof WIDTH; center?: boolean }) {
  const cls = `hidden h-10 lg:group-data-[hdr=lift]/hdr:block ${WIDTH[column]}`;
  return (
    <>
      <span aria-hidden="true" data-header-gap className={`float-right ${cls}`} />
      {center && <span aria-hidden="true" data-header-gap className={`float-left ${cls}`} />}
    </>
  );
}
