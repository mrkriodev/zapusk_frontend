import { type ClipboardEvent, type ElementType } from "react";
import { plainText, splitMath, type MathSegment } from "./mathParse";
import { renderTex } from "./katexRender";

/** Ленивая часть MathText: разбор, KaTeX и копирование исходного LaTeX */

function Formula({ seg, scope }: { seg: Extract<MathSegment, { type: "math" }>; scope: readonly string[] }) {
  const result = renderTex(seg.tex, seg.display, scope);
  if ("html" in result) {
    if (!result.html) return null; // формула из одних определений макросов
    return (
      <span
        className={seg.display ? "kb-math kb-math-display" : "kb-math"}
        data-tex={seg.raw}
        // HTML только от KaTeX (trust: false, без \href/\url), исходный текст сюда не попадает
        dangerouslySetInnerHTML={{ __html: result.html }}
      />
    );
  }
  // Формула не разобралась — исходный текст моноширинно, страница не падает
  return (
    <code
      className={`${seg.display ? "block overflow-x-auto whitespace-pre-wrap py-1" : ""} kb-math-error font-mono text-[0.88em] [overflow-wrap:anywhere]`}
      data-tex={seg.raw}
      data-math-error=""
      title={result.error}
    >
      {seg.raw}
    </code>
  );
}

/** Копирование: формулы в выделении заменяются исходным LaTeX с разделителями */
function copyAsTex(e: ClipboardEvent<HTMLElement>) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
  const range = sel.getRangeAt(0).cloneRange();
  const owner = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest("[data-tex]");
  const start = owner(range.startContainer);
  const end = owner(range.endContainer);
  if (start) range.setStartBefore(start);
  if (end) range.setEndAfter(end);
  const frag = range.cloneContents();
  const formulas = frag.querySelectorAll("[data-tex]");
  if (!formulas.length) return;
  formulas.forEach((el) => el.replaceWith(document.createTextNode(el.getAttribute("data-tex") ?? "")));
  e.clipboardData.setData("text/plain", frag.textContent ?? "");
  e.preventDefault();
}

type MathSeg = Extract<MathSegment, { type: "math" }>;
const OPEN = /[([{«„“‘]$/u;
const CLOSE = /^[)\]}»”’.,;:!?…]+/u;

/** Скобка перед строчной формулой и знаки препинания после неё не отрываются от формулы при переносе строки;
 *  переводы строк вокруг выносной формулы убираются */
function glue(segments: MathSegment[]): (string | { seg: MathSeg; before: string; after: string })[] {
  const texts = segments.map((seg) => (seg.type === "math" ? "" : seg.value));
  const out: (string | { seg: MathSeg; before: string; after: string })[] = [];
  segments.forEach((seg, i) => {
    if (seg.type !== "math") return;
    let before = "";
    let after = "";
    if (seg.display) {
      // Выносная формула — блок: пустые строки вокруг неё в тексте с pre-wrap дали бы лишние отступы
      if (segments[i - 1]?.type === "text") texts[i - 1] = texts[i - 1].replace(/[ \t]*\n[\s]*$/u, "");
      if (segments[i + 1]?.type === "text") texts[i + 1] = texts[i + 1].replace(/^[ \t]*\n\s*/u, "");
    } else {
      const prev = segments[i - 1];
      const next = segments[i + 1];
      if (prev?.type === "text") {
        before = OPEN.exec(texts[i - 1])?.[0] ?? "";
        texts[i - 1] = texts[i - 1].slice(0, texts[i - 1].length - before.length);
      }
      if (next?.type === "text") {
        after = CLOSE.exec(texts[i + 1])?.[0] ?? "";
        texts[i + 1] = texts[i + 1].slice(after.length);
      }
    }
    out.push({ seg, before, after });
  });
  // Сборка в исходном порядке: текст (уже без «приклеенных» символов) и формулы
  const result: (string | { seg: MathSeg; before: string; after: string })[] = [];
  let k = 0;
  segments.forEach((seg, i) => {
    if (seg.type === "math") result.push(out[k++]);
    else if (texts[i]) result.push(texts[i]);
  });
  return result;
}

type RichProps = { text: string; as: ElementType; className?: string; id?: string; scope: readonly string[] };

export default function MathRich({ text, as: Tag, className, id, scope }: RichProps) {
  const segments = splitMath(text);
  if (!segments.some((seg) => seg.type === "math")) return <Tag className={className} id={id}>{plainText(segments)}</Tag>;
  return (
    <Tag className={className} id={id} onCopy={copyAsTex} data-has-math="">
      {/* Текст и код `…` — как есть, React их экранирует */}
      {glue(segments).map((part, i) =>
        typeof part === "string" ? part : part.seg.display ? <Formula key={i} seg={part.seg} scope={scope} /> : (
          <span key={i} className="kb-math-glue">{part.before}<Formula seg={part.seg} scope={scope} />{part.after}</span>
        ),
      )}
    </Tag>
  );
}
