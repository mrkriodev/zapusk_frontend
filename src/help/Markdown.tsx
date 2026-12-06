import { Fragment } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ExternalLink, Info, Link2 } from "lucide-react";
import type { Block, Inline } from "./markdown";
import { t } from "../i18n/i18n";

function InlineNodes({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        if (node.type === "text") return <Fragment key={i}>{node.text}</Fragment>;
        if (node.type === "code") return <code key={i} className="rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-[0.9em] text-ink">{node.text}</code>;
        if (node.type === "strong") return <strong key={i} className="font-semibold text-ink"><InlineNodes nodes={node.children} /></strong>;
        const cls = "font-medium text-accent-text underline-offset-2 hover:text-accent-text-hover hover:underline";
        if (/^https?:\/\//i.test(node.href)) {
          return (
            <a key={i} href={node.href} target="_blank" rel="noopener noreferrer" className={`${cls} inline-flex items-center gap-0.5`}>
              <InlineNodes nodes={node.children} />
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
            </a>
          );
        }
        if (node.href.startsWith("#")) return <a key={i} href={node.href} className={cls}><InlineNodes nodes={node.children} /></a>;
        return <Link key={i} to={node.href} className={cls}><InlineNodes nodes={node.children} /></Link>;
      })}
    </>
  );
}

function Heading({ block }: { block: Extract<Block, { type: "heading" }> }) {
  const Tag = block.level === 2 ? "h2" : "h3";
  const size = block.level === 2 ? "mt-10 text-[22px] sm:text-[24px]" : "mt-7 text-[17px] sm:text-[18px]";
  return (
    <Tag id={block.id} className={`group scroll-mt-6 font-medium leading-snug tracking-tight text-ink ${size}`}>
      <InlineNodes nodes={block.children} />
      <a href={`#${block.id}`} aria-label={t("Ссылка на раздел «{name}»", { name: block.text })}
        className="ml-2 inline-flex translate-y-[-1px] align-middle text-subtle opacity-0 transition-opacity hover:text-accent focus-visible:opacity-100 group-hover:opacity-100">
        <Link2 className="h-4 w-4" strokeWidth={1.8} aria-hidden />
      </a>
    </Tag>
  );
}

/** Тело статьи «Инструкции» из разобранных блоков (src/help/markdown.ts) */
export default function Markdown({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return <Heading key={i} block={block} />;
          case "paragraph":
            return <p key={i} className="mt-3 text-[15px] leading-relaxed text-ink-2 sm:text-base"><InlineNodes nodes={block.children} /></p>;
          case "list": {
            const Tag = block.ordered ? "ol" : "ul";
            return (
              <Tag key={i} className={`mt-3 space-y-2 pl-6 text-[15px] leading-relaxed text-ink-2 marker:text-muted sm:text-base ${block.ordered ? "list-decimal marker:font-medium" : "list-disc"}`}>
                {block.items.map((item, j) => <li key={j} className="pl-1"><InlineNodes nodes={item} /></li>)}
              </Tag>
            );
          }
          case "note": {
            const warn = block.tone === "warning";
            const Icon = warn ? AlertTriangle : Info;
            return (
              <div key={i} className={`mt-4 flex gap-3 rounded-2xl px-4 py-3 ring-1 ${warn ? "bg-warning-soft ring-warning/20" : "bg-accent-soft ring-accent/15"}`}>
                <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${warn ? "text-warning" : "text-accent-text"}`} strokeWidth={1.8} aria-hidden />
                <div className="min-w-0 [&>*:first-child]:mt-0 [&_p]:text-[14px] [&_p]:sm:text-[15px] [&_ul]:text-[14px]"><Markdown blocks={block.children} /></div>
              </div>
            );
          }
          case "table":
            return (
              <div key={i} className="thin-scroll mt-4 overflow-x-auto rounded-2xl ring-1 ring-line/70">
                <table className="w-full min-w-[28rem] border-collapse text-left text-[14px]">
                  <thead className="bg-panel-2 text-ink">
                    <tr>{block.head.map((cell, j) => <th key={j} className="px-4 py-2.5 font-medium"><InlineNodes nodes={cell} /></th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-panel text-ink-2">
                    {block.rows.map((row, j) => (
                      <tr key={j}>{row.map((cell, k) => <td key={k} className="px-4 py-2.5 align-top"><InlineNodes nodes={cell} /></td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}
