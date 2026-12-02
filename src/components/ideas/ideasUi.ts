import { useSyncExternalStore } from "react";
import type { Idea, IdeaSection, IdeaType } from "../../types/apiTypes/IdeaTypes";

// Состояние «Лампочки», общее для всех страниц (Layout перемонтируется при переходах).
type IdeasUiState = {
  panelOpen: boolean;
  /** Момент, когда сервер подтвердил сохранение идеи — запускает анимацию */
  ignitedAt: number | null;
  /** Номер последней отправленной идеи для подсказки */
  lastNumber: string | null;
};

let state: IdeasUiState = { panelOpen: false, ignitedAt: null, lastNumber: null };
const listeners = new Set<() => void>();
const emit = (next: Partial<IdeasUiState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

export const ideasUi = {
  open: () => emit({ panelOpen: true }),
  close: () => emit({ panelOpen: false }),
  /** Вызывать только после ответа сервера, что идея сохранена */
  ignite: (number: string) => emit({ panelOpen: false, ignitedAt: Date.now(), lastNumber: number }),
  dismissToast: () => emit({ lastNumber: null }),
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const useIdeasUi = () => useSyncExternalStore(subscribe, () => state);

// Подписи — русские ключи, перевод через t() при выводе
export const IDEA_SECTIONS: { value: IdeaSection; label: string }[] = [
  { value: "home", label: "Главная" },
  { value: "core", label: "Ядро знаний" },
  { value: "lab", label: "Лаборатория" },
  { value: "mplace", label: "Моделплейс" },
  { value: "fab", label: "Фабрика" },
  { value: "studio", label: "Студия" },
  { value: "cabinet", label: "Личный кабинет" },
];

export const IDEA_TYPES: { value: IdeaType; label: string }[] = [
  { value: "feature", label: "Новая функция" },
  { value: "improvement", label: "Улучшение" },
  { value: "product_class", label: "Класс изделий или материал" },
  { value: "knowledge_source", label: "Источник для ядра знаний" },
  { value: "other", label: "Другое" },
];


/* ---------- Новые статусы идей: точка на лампочке ---------- */
// Храним последний статус, который пользователь видел в «Моих идеях».
// Для идеи, которую ещё не видели, отправной статус — «submitted»: свою только что отправленную идею точкой не помечаем.

const SEEN_KEY = "zapusk.ideas.seen";
let seen: Record<string, string> = (() => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
})();
const seenListeners = new Set<() => void>();

/** Отметка «что автор уже видел»: статус и время последнего ответа платформы */
const mark = (idea: Idea) => (idea.reply_at ? `${idea.status}|${idea.reply_at}` : idea.status);

function unseenUpdate(idea: Idea) {
  const previous = seen[idea.id] ?? "submitted";
  if (previous === mark(idea)) return undefined;
  return previous.split("|")[0] === idea.status ? "reply" : "status";
}

export function hasUnseenStatus(ideas: Idea[]) {
  return ideas.some(unseenUpdate);
}

/** Идеи, у которых с прошлого просмотра сменился статус или пришёл ответ, — подсвечиваем в «Моих идеях» */
let highlight: Map<string, "status" | "reply"> = new Map();

export function getIdeasHighlight(ideas: Idea[]) {
  const next = new Map(highlight);
  for (const idea of ideas) {
    const update = unseenUpdate(idea);
    if (update) next.set(idea.id, update);
  }
  return next;
}

export function clearIdeasHighlight() {
  if (!highlight.size) return;
  highlight = new Map();
  seenListeners.forEach((l) => l());
}

export function markIdeasSeen(ideas: Idea[]) {
  const next: Record<string, string> = {};
  for (const idea of ideas) next[idea.id] = mark(idea);
  if (JSON.stringify(next) === JSON.stringify(seen)) return;
  // Метки остаются до выхода из раздела, даже когда точка уже погасла.
  highlight = getIdeasHighlight(ideas);
  seen = next;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* приватный режим — точка просто не запомнится */
  }
  seenListeners.forEach((l) => l());
}

export const useIdeasSeen = () =>
  useSyncExternalStore(
    (cb) => {
      seenListeners.add(cb);
      return () => {
        seenListeners.delete(cb);
      };
    },
    () => seen,
  );

/** Последний ответ платформы; этап — для «Принята в план», ссылка — для «Реализована» */
export function ideaReply(idea: Idea) {
  const text = idea.reply?.trim() ? idea.reply : null;
  const stage = idea.status === "planned" ? (idea.planned_stage ?? null) : null;
  const link = idea.status === "done" ? (idea.done_link ?? null) : null;
  return { text, stage, link };
}
