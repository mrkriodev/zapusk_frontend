import type { ReactNode } from "react";
import MathText from "../../../../src/math/MathText";
import { parseBlocks } from "./blocks";

/**
 * Markdown записи обновления — безопасное подмножество без HTML: заголовки ##/###, абзацы, списки,
 * цитаты, код, разделитель, **жирный**, *курсив*, `код`, ссылки http(s) и картинки ![подпись](media:id).
 * Формулы — как в Ядре знаний: MathText (KaTeX грузится лениво, только если в тексте есть разделители).
 * Формулы вырезаются до разбора разметки, чтобы `*` и `_` внутри них не стали курсивом.
 */

type MediaRender = (id: string, caption: string) => ReactNode;

const MATH = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(MATH).forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) {
      out.push(<MathText key={`${key}m${i}`} as="span" text={part} />);
      return;
    }
    part.split(INLINE).forEach((tok, j) => {
      if (!tok) return;
      const k = `${key}-${i}-${j}`;
      if (j % 2 === 0) out.push(tok);
      else if (tok.startsWith("`")) out.push(<code key={k} className="rounded bg-panel-2 px-1 py-px font-mono text-[0.88em] [overflow-wrap:anywhere]">{tok.slice(1, -1)}</code>);
      else if (tok.startsWith("**")) out.push(<strong key={k} className="font-semibold text-ink">{inline(tok.slice(2, -2), k)}</strong>);
      else if (tok.startsWith("*")) out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>);
      else {
        const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)!;
        const href = m[2];
        out.push(
          /^https?:\/\//.test(href) ? (
            <a key={k} href={href} target="_blank" rel="noreferrer noopener" className="text-accent-text underline-offset-2 hover:underline [overflow-wrap:anywhere]">
              {m[1]}
            </a>
          ) : (
            m[1]
          ),
        );
      }
    });
  });
  return out;
}

const H = { 2: "mt-6 text-lg", 3: "mt-5 text-base", 4: "mt-4 text-[15px]" } as const;

export default function Markdown({ text, media }: { text: string; media: MediaRender }) {
  const blocks = parseBlocks(text);
  if (!blocks.length) return <p className="text-sm text-muted">Текст пока не заполнен.</p>;
  return (
    <div data-testid="update-body" className="min-w-0 break-words text-[15px] leading-relaxed text-ink-2 [&>*:first-child]:mt-0">
      {blocks.map((b, i) => {
        const k = String(i);
        switch (b.t) {
          case "h": {
            const Tag = `h${b.level}` as "h2" | "h3" | "h4";
            return <Tag key={k} className={`${H[b.level]} mb-2 font-semibold text-ink`}>{inline(b.text, k)}</Tag>;
          }
          case "p":
            return <p key={k} className="mt-3 whitespace-pre-line">{inline(b.text, k)}</p>;
          case "ul":
          case "ol": {
            const Tag = b.t;
            return (
              <Tag key={k} className={`mt-3 space-y-1 pl-5 ${b.t === "ul" ? "list-disc" : "list-decimal"}`}>
                {b.items.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}
              </Tag>
            );
          }
          case "quote":
            return <blockquote key={k} className="mt-3 whitespace-pre-line border-l-2 border-line-strong pl-3 text-muted">{inline(b.text, k)}</blockquote>;
          case "code":
            return <pre key={k} className="thin-scroll mt-3 overflow-x-auto rounded-xl bg-panel-2 p-3 font-mono text-[13px] text-ink">{b.text}</pre>;
          case "hr":
            return <hr key={k} className="my-5 border-line" />;
          case "img":
            return <figure key={k} className="mt-4">{media(b.id, b.caption)}</figure>;
        }
      })}
    </div>
  );
}
