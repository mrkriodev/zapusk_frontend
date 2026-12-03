import { forwardRef, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Единый выпадающий список сайта (T74). Внутри — нативный <select>: системный список вариантов,
 * клавиатура, экранные дикторы и мобильные пикеры работают без своего кода. Снаружи — общий вид:
 * одна стрелка, одно кольцо фокуса, одни состояния hover / disabled / ошибка.
 *
 * field   — поле формы, 44 px (как поля входа);
 * compact — поле в плотной форме, 36 px;
 * pill    — переключатель в панели инструментов (сортировка, роль, организация), 36 px;
 * chip    — встроенный в другое поле (раздел в строке вопроса ядра знаний), 32 px.
 */
export type SelectVariant = "field" | "compact" | "pill" | "chip";

const BASE =
  "peer min-w-0 cursor-pointer appearance-none truncate text-ink outline-none transition-[background-color,box-shadow] duration-150 " +
  "focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:text-subtle aria-[invalid=true]:ring-danger/70";

const VARIANT: Record<SelectVariant, string> = {
  field: "h-11 w-full rounded-xl bg-card pl-3.5 pr-10 text-base sm:text-[15px] ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  compact: "h-9 w-full rounded-xl bg-card pl-3 pr-9 text-base sm:text-sm ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  pill: "h-9 rounded-full bg-card pl-4 pr-9 text-base sm:text-sm ring-1 ring-line-strong hover:ring-subtle disabled:bg-panel disabled:hover:ring-line-strong",
  chip: "h-8 rounded-full bg-panel pl-3 pr-8 text-[13px] text-ink-2 hover:bg-panel-3",
};

const WRAP: Record<SelectVariant, string> = {
  field: "relative block w-full",
  compact: "relative block w-full",
  pill: "relative inline-flex max-w-full",
  chip: "relative inline-flex max-w-full",
};

const ICON: Record<SelectVariant, string> = {
  field: "right-3.5 h-4 w-4",
  compact: "right-3 h-4 w-4",
  pill: "right-3 h-4 w-4",
  chip: "right-2.5 h-3.5 w-3.5",
};

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  variant?: SelectVariant;
  /** Классы обёртки: ширина и раскладка (сам select занимает обёртку целиком) */
  wrapperClassName?: string;
};

const SelectBox = forwardRef<HTMLSelectElement, Props>(function SelectBox({ variant = "field", className = "", wrapperClassName = "", children, ...props }, ref) {
  return (
    <span className={`${WRAP[variant]} ${wrapperClassName}`}>
      <select ref={ref} {...props} className={`${BASE} ${VARIANT[variant]} ${className}`}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        strokeWidth={1.8}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted peer-disabled:text-subtle ${ICON[variant]}`}
      />
    </span>
  );
});

export default SelectBox;
