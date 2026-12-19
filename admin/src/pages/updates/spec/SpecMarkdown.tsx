import { createContext, Fragment, memo, useContext, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import MathText from "../../../../../src/math/MathText";
import { escapeRe, type Block } from "./parse";

/**
 * Рендер блоков ТЗ без сырого HTML: React экранирует текст, разметку даёт только KaTeX (лениво, через MathText).
 * Строчные формулы — \( \) и $$ $$; одиночный «$» формулой не считается (в ТЗ это nginx и регулярки в `коде`).
 * Ссылки «#якорь» ведут внутри ТЗ (через onAnchor — страница может смениться), http(s) — в новой вкладке.
 * Подсветка поиска — <mark data-hit> по всему видимому тексту, включая `код` и ячейки таблиц.
 */

type Ctx = { hl: RegExp | null; onAnchor: (anchor: string) => void; anchorHref: (anchor: string) => string };
const SpecCtx = createContext<Ctx>({ hl: null, onAnchor: () => {}, anchorHref: (a) => `#${a}` });

function Hl({ text }: { text: string }) {
  const { hl } = useContext(SpecCtx);
  if (!hl) return <>{text}</>;
  const parts = text.split(hl);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <mark key={i} data-hit className="rounded-sm bg-warning-soft px-px text-ink ring-1 ring-warning/40">{p}</mark> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

const INLINE = /\\\((.+?)\\\)|\$\$(.+?)\$\$|`([^`]+)`|\\([\\`*_{}#+\-.!|<>~[\]()])|\*\*(.+?)\*\*|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)<»]+[^\s)<.,;:!?»])/g;

const linkCls = "text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-accent-text [overflow-wrap:anywhere]";

function SpecLink({ href, children }: { href: string; children: ReactNode }) {
  const { onAnchor, anchorHref } = useContext(SpecCtx);
  if (href.startsWith("#")) {
    const anchor = decodeURIComponent(href.slice(1));
    return (
      <a
        href={anchorHref(anchor)}
        className={linkCls}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onAnchor(anchor);
        }}
      >
        {children}
      </a>
    );
  }
  if (/^https?:\/\//i.test(href)) return <a href={href} target="_blank" rel="noopener noreferrer" className={linkCls}>{children}</a>;
  return <>{children}</>;
}

export function Inline({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push(<Hl key={k++} text={text.slice(last, m.index)} />);
    const [all, tex, tex2, code, escaped, bold, em, linkText, href, bare] = m;
    if (tex !== undefined || tex2 !== undefined) out.push(<MathText key={k++} as="span" text={tex !== undefined ? `\\(${tex}\\)` : `\\(${tex2}\\)`} />);
    else if (code !== undefined) out.push(<code key={k++} className="rounded bg-panel-2 px-1 py-px font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]"><Hl text={code} /></code>);
    else if (escaped !== undefined) out.push(escaped);
    else if (bold !== undefined) out.push(<strong key={k++} className="font-semibold text-ink"><Inline text={bold} /></strong>);
    else if (em !== undefined) out.push(<em key={k++}><Inline text={em} /></em>);
    else if (linkText !== undefined) out.push(<SpecLink key={k++} href={href}><Inline text={linkText} /></SpecLink>);
    else if (bare !== undefined) out.push(<SpecLink key={k++} href={bare}><Hl text={bare} /></SpecLink>);
    else out.push(all);
    last = m.index! + all.length;
  }
  if (last < text.length) out.push(<Hl key={k} text={text.slice(last)} />);
  return <>{out}</>;
}

const H: Record<number, string> = {
  1: "text-2xl font-semibold tracking-tight",
  2: "mt-8 text-xl font-semibold tracking-tight",
  3: "mt-7 text-lg font-semibold",
  4: "mt-5 text-base font-semibold",
  5: "mt-4 text-[15px] font-semibold",
  6: "mt-4 text-sm font-semibold uppercase tracking-wide",
};

function Heading({ b }: { b: Extract<Block, { kind: "heading" }> }) {
  const { anchorHref } = useContext(SpecCtx);
  const Tag = `h${Math.min(b.level, 6)}` as "h1";
  return (
    <Tag id={b.id} data-spec-heading className={`group scroll-mt-24 text-balance break-words text-ink first:mt-0 ${H[b.level] ?? H[6]}`}>
      <Inline text={b.text} />
      <a href={anchorHref(b.id)} aria-label="Ссылка на раздел" className="ml-1.5 inline-flex align-middle text-subtle opacity-0 transition-opacity hover:text-accent-text focus-visible:opacity-100 group-hover:opacity-100">
        <Link2 className="h-4 w-4" />
      </a>
    </Tag>
  );
}

function render(b: Block, key: number): ReactNode {
  switch (b.kind) {
    case "heading":
      return <Heading key={key} b={b} />;
    case "paragraph":
      return <p key={key} className="mt-3 leading-relaxed"><Inline text={b.text} /></p>;
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag key={key} start={b.ordered && b.start !== 1 ? b.start : undefined} className={`mt-3 space-y-1.5 pl-6 leading-relaxed marker:text-subtle ${b.ordered ? "list-decimal" : "list-disc"} [&_ol]:mt-1.5 [&_ul]:mt-1.5`}>
          {b.items.map((it, j) => (
            <li key={j} className="pl-1">
              <Inline text={it.text} />
              {it.children.map(render)}
            </li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div key={key} className="thin-scroll mt-4 max-w-full overflow-x-auto rounded-xl ring-1 ring-line" data-spec-table>
          <table className="w-full border-collapse text-sm">
            <thead className="bg-panel-2 text-left text-ink">
              <tr>{b.head.map((c, j) => <th key={j} style={{ textAlign: b.align[j] ?? undefined }} className="min-w-28 px-3 py-2 align-bottom font-semibold"><Inline text={c} /></th>)}</tr>
            </thead>
            <tbody>
              {b.rows.map((r, j) => (
                <tr key={j} className="border-t border-line">
                  {r.map((c, n) => <td key={n} style={{ textAlign: b.align[n] ?? undefined }} className="min-w-28 break-words px-3 py-2 align-top"><Inline text={c} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "math":
      return <MathText key={key} as="div" className="thin-scroll my-3 overflow-x-auto overflow-y-hidden py-1 text-center" text={`\\[${b.tex}\\]`} />;
    case "quote":
      return <blockquote key={key} className="mt-3 border-l-2 border-line-strong pl-3 text-muted">{b.blocks.map(render)}</blockquote>;
    case "code":
      return <pre key={key} className="thin-scroll mt-3 overflow-x-auto rounded-xl bg-panel-2 p-3 font-mono text-[13px] text-ink"><Hl text={b.text} /></pre>;
    case "hr":
      return <hr key={key} className="my-6 border-line" />;
  }
}

type Props = { blocks: Block[]; highlight: string; onAnchor: (anchor: string) => void; anchorHref: (anchor: string) => string };

/** Страница ТЗ. memo: при наборе в поиске без смены подсветки не перерисовывается */
export const SpecMarkdown = memo(function SpecMarkdown({ blocks, highlight, onAnchor, anchorHref }: Props) {
  const q = highlight.trim();
  const hl = q.length >= 2 ? new RegExp(`(${escapeRe(q)})`, "gi") : null;
  return (
    <SpecCtx.Provider value={{ hl, onAnchor, anchorHref }}>
      <div data-testid="spec-body" className="min-w-0 break-words text-[15px] text-ink-2">{blocks.map(render)}</div>
    </SpecCtx.Provider>
  );
});
