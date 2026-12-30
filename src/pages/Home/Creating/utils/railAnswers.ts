import type { Message } from "../../../../types/apiTypes/MessageTypes";
import { KNOWLEDGE_RETRY } from "../../../../types/apiTypes/DialogTypes";

/** Ответ системы на рисках слева: вопрос, начало ответа и время */
export type RailAnswer = { id: string; title: string; text: string; time: string };

/** Служебные реплики, а не ответы: «Читаю файл…», «Запускаю проверку черновика…» — одно предложение */
const SERVICE = /^(?:Читаю файл|Запускаю )[^\n]*$/;

/** Начало ответа обычной строкой: без разметки Markdown, ссылок и знаков формул */
export function plainPreview(content: string): string {
  return content
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|[-*•]|>)\s+/gm, "")
    .replace(/\\[()[\]]|\*\*|`+/g, "")
    .replace(/\/v1\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

/** По одной риске на каждый содержательный ответ системы, в порядке ленты */
export function railAnswers(messages: Message[]): RailAnswer[] {
  const result: RailAnswer[] = [];
  let question = "";
  for (const message of messages) {
    if (message.role === "user") {
      // «Повторить» — тот же вопрос; вложение без текста подписываем именем файла
      if (message.content.trim() !== KNOWLEDGE_RETRY) question = message.attachment?.name ?? plainPreview(message.content);
      continue;
    }
    if (message.role !== "assistant" || message.attachment) continue;
    const text = plainPreview(message.content);
    if (!text || (SERVICE.test(message.content.trim()) && !message.cad_state_id && !message.generation_failure)) continue;
    result.push({ id: message.id, title: question, text, time: message.created_at });
  }
  return result;
}
