import { createContext, Suspense, useContext, useMemo, type ElementType, type ReactNode } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { hasMath, plainText, splitMath } from "./mathParse";

/**
 * Текст ядра знаний с формулами LaTeX. Если в тексте нет даже возможных разделителей ($, \(, \[, \begin) —
 * обычный текст, ничего не грузится. Иначе разбор и KaTeX подгружаются ленивым чанком; пока он грузится,
 * виден исходный текст. Текст и код выводятся как есть (React экранирует), HTML — только от KaTeX
 * (trust: false). Копирование выделения даёт исходный LaTeX.
 */

const MathRich = lazyChunk(() => import("./MathRich"));

/** Быстрая проверка без разбора: могут ли в тексте быть формулы */
const MAYBE_MATH = /\$|\\[([]|\\begin\{/;

/**
 * Макросы \newcommand/\def действуют в области — беседе или фрагменте, а не на весь сайт.
 * Область хранит тексты с определениями, макросы из них достаёт ленивый чанк.
 */
const ScopeContext = createContext<readonly string[]>([]);
const DEFINES = /\\(?:re)?newcommand|\\def\\/;

export function MathScope({ texts, children }: { texts: (string | null | undefined)[]; children: ReactNode }) {
  const parent = useContext(ScopeContext);
  const own = texts.filter((text): text is string => Boolean(text) && DEFINES.test(text as string));
  const key = own.join("\u0000");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => (own.length ? [...parent, ...own] : parent), [key, parent]);
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}

type Props = { text: string | null | undefined; as?: ElementType; className?: string; id?: string };

export default function MathText({ text, as: Tag = "p", className, id }: Props) {
  const scope = useContext(ScopeContext);
  if (!text || !MAYBE_MATH.test(text)) return <Tag className={className} id={id}>{text}</Tag>;
  // Разбор лёгкий и без зависимостей: без формул («\$7», «$5 и $10») KaTeX не грузим, а «\$» показываем знаком доллара
  const segments = splitMath(text);
  const plain = <Tag className={className} id={id}>{plainText(segments)}</Tag>;
  if (!hasMath(segments)) return plain;
  return (
    <Suspense fallback={plain}>
      <MathRich text={text} as={Tag} className={className} id={id} scope={scope} />
    </Suspense>
  );
}
