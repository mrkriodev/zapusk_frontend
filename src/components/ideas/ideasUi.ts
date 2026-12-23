import { useSyncExternalStore } from "react";
import type { Idea, IdeaSection, IdeaType } from "../../types/apiTypes/IdeaTypes";
import { getAuthState, needsReaccept, onAccountChange } from "../../auth/authStore";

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
/** Esc — как кнопка «Закрыть», где бы ни был фокус. Слушатель ставится в момент открытия, а не в окне: окно — ленивый
 *  чанк, и Esc сразу после щелчка по лампочке (окно ещё грузится, фокус на лампочке) тоже закрывает.
 *  Открытый свой список (SelectBox, SelectPopup) гасит свой Esc сам (defaultPrevented): первый Esc закрывает только его.
 *  Поверх открыто окно входа или ограничения — Esc закрывает его (их слушатели на window, после document), а не окно идеи.
 *  Поверх окно повторного принятия документов — Esc ничего не закрывает, даже если фокус ушёл из его формы */
const onEscape = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
  const auth = getAuthState();
  if (auth.dialog || auth.gate || needsReaccept(auth)) return;
  event.preventDefault();
  emit({ panelOpen: false });
};
const emit = (next: Partial<IdeasUiState>) => {
  const was = state.panelOpen;
  state = { ...state, ...next };
  if (typeof document !== "undefined" && was !== state.panelOpen) {
    if (state.panelOpen) document.addEventListener("keydown", onEscape);
    else document.removeEventListener("keydown", onEscape);
  }
  listeners.forEach((l) => l());
};

/** Кнопка, которой открыли окно идеи: после закрытия фокус возвращается на неё (Esc, «Закрыть», подложка, отправка) */
let opener: HTMLElement | null = null;
const openerOf = (from: unknown): HTMLElement | null => {
  if (from instanceof HTMLElement) return from;
  // onClick={ideasUi.open}: событие React — кнопка в currentTarget (Safari не ставит фокус на кнопку по щелчку)
  const target = from && typeof from === "object" && "currentTarget" in from ? (from as { currentTarget: unknown }).currentTarget : null;
  if (target instanceof HTMLElement) return target;
  const active = typeof document !== "undefined" ? document.activeElement : null;
  return active instanceof HTMLElement && active !== document.body ? active : null;
};

/** Черновик идеи до отправки: окно закрыли (Esc, «Закрыть», подложка) — при следующем открытии всё на месте, ничего не
 *  пропадает молча. Только в памяти вкладки, вместе с вложением. Привязан к аккаунту: выход (и по 401) или вход
 *  другим пользователем стирает его вместе с файлом — подписка на смену аккаунта ниже, в самом хранилище входа,
 *  поэтому работает и на страницах, где IdeaPanelHost не смонтирован (например /profile). Начатая гостем идея идёт через вход по intent (T180). */
export type IdeaDraftState = {
  description: string;
  section: IdeaSection;
  type: IdeaType;
  shareContext: boolean;
  contactAllowed: boolean;
  file: File | null;
  owner: string | null;
};
let draftState: IdeaDraftState | null = null;
export const ideaDraft = {
  /** Черновик этого пользователя; чужой стирается */
  take: (owner: string | null): IdeaDraftState | null => {
    if (draftState && draftState.owner !== owner) draftState = null;
    return draftState;
  },
  set: (next: IdeaDraftState | null) => { draftState = next; },
  clear: () => { draftState = null; },
};

// Выход, истёкшая сессия, вход (в том числе тем же или другим пользователем): черновик прежнего стирается вместе с файлом.
// Окно аккаунта закрывается; окно гостя при входе остаётся — его идея продолжится после входа (T180, intent)
onAccountChange((prev) => {
  draftState = null;
  if (prev !== null && state.panelOpen) emit({ panelOpen: false });
});

export const ideasUi = {
  open: (from?: unknown) => {
    opener = openerOf(from);
    emit({ panelOpen: true });
  },
  close: () => emit({ panelOpen: false }),
  /** Вызывает окно при закрытии: фокус — на кнопку, которой его открыли, если она ещё на странице */
  restoreFocus: () => {
    const el = opener;
    opener = null;
    if (el?.isConnected) el.focus({ preventScroll: true });
  },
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
