import type { ConfirmCard } from "../../../../types/apiTypes/DialogTypes";

const MARKS = /^[✓!✗] /;

/**
 * Бэкенд (api/confirm_card.card_text) дублирует карточку «Как я понял» текстом в ответе чата для клиентов,
 * которые не рисуют draft.confirm_card. Когда карточка показана, этот блок из текста убираем:
 * строка «{title}:», строки полей «✓ / ! / ✗ …» и строка card.message. Остальной текст ответа не трогаем.
 */
export function stripConfirmCardText(text: string, card: ConfirmCard): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === `${card.title}:`);
  if (start < 0) return text;
  let end = start + 1;
  while (end < lines.length && MARKS.test(lines[end])) end += 1;
  if (end === start + 1) return text;
  if (card.message && lines[end]?.trim() === card.message.trim()) end += 1;
  const before = lines.slice(0, start).join("\n").replace(/\s+$/, "");
  const after = lines.slice(end).join("\n").replace(/^\s+/, "");
  return before && after ? `${before}\n\n${after}` : before || after;
}
