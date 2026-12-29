import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { renderTex } from "../math/katexRender";
import type { Block } from "./blocks";

/**
 * Markdown страниц справочника → React. Поддержан ровно тот набор, что есть в материалах:
 * заголовки ##/###, абзацы, списки (- и 1., с вложенностью), таблицы, формулы \( \) и \[ \] (KaTeX),
 * **жирный**, `код`, ссылки [текст](адрес) и голые https-адреса. HTML из текста не выводится:
 * React экранирует текст, разметку даёт только KaTeX (trust: false). Формулы рисуются синхронно —
 * пререндер сохраняет готовый HTML KaTeX в статической странице.
 */

/** Строчная формула: на телефоне длинная не выходит за колонку — прокручивается внутри себя (страница вбок не едет) */
const INLINE_MATH = "sp-math max-sm:inline-block max-sm:max-w-full max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:align-middle";

/** Формула KaTeX; при ошибке разбора — исходный LaTeX моноширинным шрифтом */
export function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const r = renderTex(tex, display);
  if ("error" in r) return <code className="font-mono text-[0.9em]" title={r.error}>{tex}</code>;
  const Tag = display ? "div" : "span";
  return <Tag className={display ? "sp-math-display my-3 overflow-x-auto overflow-y-hidden py-1" : INLINE_MATH} dangerouslySetInnerHTML={{ __html: r.html }} />;
}

/** Столбцов, начиная с которых таблица занимает всю ширину статьи */
const WIDE_TABLE_COLS = 7;

// T221: «\*», «\_», «\#»… — markdown-экранирование: показываем сам символ. Формулы \(…\) разбираются раньше,
// поэтому «\(» и «\[» здесь не трогаем; внутри `кода` экранирование остаётся как есть.
// Голый адрес — только ASCII: в zh за адресом сразу идут «；», «，», «（» и текст, они в ссылку не попадают (29.12).
const INLINE = /\\\((.+?)\\\)|`([^`]+)`|\\([\\`*_{}#+\-.!|<>~])|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)<\u0080-\uffff]+[^\s)<.,;:!?»\u0080-\uffff])/g;

const linkClass = "text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-accent-text";

function SmartLink({ href, children }: { href: string; children: ReactNode }) {
  if (href.startsWith("/")) return <Link to={href} className={linkClass}>{children}</Link>;
  return <a href={href} target="_blank" rel="noopener noreferrer" className={`${linkClass} break-words`}>{children}</a>;
}

export function Inline({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [, tex, code, escaped, bold, linkText, href, bare] = m;
    if (tex !== undefined) out.push(<Tex key={k++} tex={tex} />);
    else if (escaped !== undefined) out.push(escaped);
    else if (code !== undefined) out.push(<code key={k++} className="rounded bg-panel-2 px-1 py-0.5 font-mono text-[0.9em]">{code}</code>);
    else if (bold !== undefined) out.push(<strong key={k++} className="font-semibold text-ink"><Inline text={bold} /></strong>);
    else if (linkText !== undefined) out.push(<SmartLink key={k++} href={href}><Inline text={linkText} /></SmartLink>);
    else if (bare !== undefined) out.push(<SmartLink key={k++} href={bare}>{bare}</SmartLink>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

type RenderOpts = { directive?: (name: string) => ReactNode; faq?: boolean };

function renderBlock(b: Block, key: number | string, opts: RenderOpts = {}): ReactNode {
  switch (b.kind) {
    case "heading":
      return b.level === 2
        ? <h2 key={key} id={b.id} className="mt-10 scroll-mt-20 text-xl font-semibold tracking-tight text-ink text-balance sm:text-2xl"><Inline text={b.text} /></h2>
        : <h3 key={key} id={b.id} className="mt-6 scroll-mt-20 text-lg font-semibold text-ink text-balance"><Inline text={b.text} /></h3>;
    case "paragraph": {
      const faq = opts.faq ? /^\*\*(.+?)\*\*\s*([\s\S]+)$/.exec(b.text) : null;
      if (faq)
        return (
          <div key={key} className="mt-4 rounded-xl bg-panel p-4 ring-1 ring-line/70" data-faq>
            <h3 className="font-semibold text-ink"><Inline text={faq[1]} /></h3>
            <p className="mt-1.5 leading-relaxed text-ink-2"><Inline text={faq[2]} /></p>
          </div>
        );
      return <p key={key} className="mt-4 leading-relaxed text-ink-2"><Inline text={b.text} /></p>;
    }
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag key={key} className={`mt-4 space-y-1.5 pl-6 leading-relaxed text-ink-2 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-subtle`}>
          {b.items.map((it, j) => (
            <li key={j} className="pl-1">
              <Inline text={it.text} />
              {it.children.map((c, n) => renderBlock(c, n, opts))}
            </li>
          ))}
        </Tag>
      );
    }
    case "table": {
      // Широкие таблицы (свойства материалов, от 7 столбцов) — на всю ширину статьи (data-wide), столбцы не уже 5rem
      const wide = b.head.length >= WIDE_TABLE_COLS;
      const cell = wide ? "min-w-20" : "min-w-28";
      return (
        <div key={key} data-wide={wide || undefined} className="thin-scroll mt-4 overflow-x-auto rounded-xl ring-1 ring-line/70">
          {/* Ячейки переносятся (в т. ч. иероглифы и ссылки-источники); не помещается — горизонтальный скролл внутри блока */}
          <table className="w-full border-collapse text-sm">
            <thead className="bg-panel-2 text-left text-ink">
              <tr>{b.head.map((c, j) => <th key={j} className={`${cell} px-3 py-2 font-semibold`}><Inline text={c} /></th>)}</tr>
            </thead>
            <tbody className="text-ink-2">
              {b.rows.map((r, j) => (
                <tr key={j} className="border-t border-line">{r.map((c, n) => <td key={n} className={`${cell} break-words px-3 py-2 align-top`}><Inline text={c} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "math":
      return <Tex key={key} tex={b.tex} display />;
    case "directive":
      return <Fragment key={key}>{opts.directive?.(b.name) ?? null}</Fragment>;
  }
}

/** Для каждого блока: лежит ли он в разделе «## FAQ» (до следующего заголовка второго уровня) */
function faqFlags(blocks: Block[]): boolean[] {
  const out: boolean[] = [];
  blocks.reduce((inFaq, b) => {
    const next = b.kind === "heading" && b.level === 2 ? b.text.trim() === "FAQ" : inFaq;
    out.push(next);
    return next;
  }, false);
  return out;
}

/** Блоки страницы; внутри раздела «FAQ» абзацы «**Вопрос** ответ» рисуются карточками */
export function Markdown({ blocks, directive }: { blocks: Block[]; directive?: (name: string) => ReactNode }) {
  const faq = faqFlags(blocks);
  return <>{blocks.map((b, i) => renderBlock(b, i, { directive, faq: faq[i] }))}</>;
}
