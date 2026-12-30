/** Текст выделения одной строкой: формула целиком, исходным LaTeX (в разметке она записана дважды) */
export function selectedText(source: Range): string {
  const range = source.cloneRange();
  const owner = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest("[data-tex]");
  const start = owner(range.startContainer);
  const end = owner(range.endContainer);
  if (start) range.setStartBefore(start);
  if (end) range.setEndAfter(end);
  const fragment = range.cloneContents();
  fragment.querySelectorAll("button, summary").forEach((el) => el.remove());
  fragment.querySelectorAll("[data-tex]").forEach((el) => el.replaceWith(el.getAttribute("data-tex") ?? ""));
  fragment.querySelectorAll("p, li, div, br").forEach((el) => el.after(" "));
  return (fragment.textContent ?? "").replace(/\s+/g, " ").trim();
}
