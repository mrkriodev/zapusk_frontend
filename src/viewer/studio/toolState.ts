import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { StudioModel } from "./types";

/**
 * Состояние инструментов Студии, переживающее пересоздание просмотрщика и перемонтирование окна
 * (смена раскладки при изменении размера окна, смена темы или языка). Живёт до явного закрытия окна.
 */
const cache = new Map<string, unknown>();

const prefix = (model: Pick<StudioModel, "conversationId" | "version">) => `${model.conversationId}:${model.version}:`;

export function useToolState<T>(model: Pick<StudioModel, "conversationId" | "version">, key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const id = prefix(model) + key;
  const [value, setValue] = useState<T>(() => (cache.has(id) ? (cache.get(id) as T) : initial));
  useEffect(() => { cache.set(id, value); }, [id, value]);
  return [value, setValue];
}

/** Забыть состояние инструментов модели (окно закрыто пользователем) */
export function clearToolState(model: Pick<StudioModel, "conversationId" | "version">) {
  const p = prefix(model);
  for (const k of [...cache.keys()]) if (k.startsWith(p)) cache.delete(k);
}
