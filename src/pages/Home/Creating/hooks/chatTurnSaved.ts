// T151-7: ленивый чанк — ручной повтор хода чата («Повторить» в ленте и в карточке подтверждения).
// Тот же request_id сервер воспроизводит только из сохранённого хода (replayed_turn), а идущий ход запустился бы
// второй раз — второй вызов LLM. Поэтому сначала смотрим историю: ход сохранён — повтор вернёт его без вызова модели.
import type { Message } from '../../../../types/apiTypes/MessageTypes';

/** Через сколько после отправки ход точно не идёт и повтор не запустит второй вызов LLM */
const TURN_DEAD_MS = 10 * 60_000;
const checking = new Set<string>();

const count = (messages: Message[] | undefined, text: string) =>
  messages?.filter((m) => m.role === 'user' && m.content === text).length ?? 0;

export async function resendRunning(
  { turn, running }: { turn: { request: { request_id: string; text: string }; createdAt: string }; running?: { before?: Message[] } },
  load: () => Promise<{ messages: Message[] }>,
  send: () => void,
) {
  const id = turn.request.request_id;
  if (!running || Date.now() - Date.parse(turn.createdAt) >= TURN_DEAD_MS) return send();
  if (checking.has(id)) return;
  checking.add(id);
  let saved = false;
  try {
    // В истории больше сообщений пользователя с этим текстом, чем было до отправки: ход сохранён
    saved = count((await load()).messages, turn.request.text) > count(running?.before, turn.request.text);
  } catch { /* сеть: считаем, что ответа ещё нет */ }
  checking.delete(id);
  if (saved) send();
}
