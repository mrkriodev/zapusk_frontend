import { useSyncExternalStore } from "react";
import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { authStore, getAuthToken, onAccountChange } from "../auth/authStore";
import { baseApi } from "../api/baseApi";
import { store } from "../store/store";
import { getLocale, t } from "../i18n/i18n";
import type { CadDownloadFormat } from "../types/apiTypes/CadTypes";

// Скачивание файлов модели (STL, STEP, 3MF, параметры) с ходом загрузки и защитой от второго нажатия.
// Файл приходит по fetch с заголовками входа и целиком собирается в Blob — сохранить его браузер может только
// в конце, поэтому до этого кнопка сама показывает «Готовим файл…», а с первых байтов — «Скачиваем…» и процент
// (по X-File-Size или Content-Length) или мегабайты.
// Состояние общее для всех кнопок одного файла (диалог, список версий, окно 3D, «Мои объекты»): второй клик
// там или здесь не начинает вторую загрузку.

export type CadTarget = {
  conversationId: string; version: number; format: CadDownloadFormat; fileName?: string;
  /** Другой файл той же версии (путь от API_BASE_URL, напр. вариант серии); без него — …/cad/{version}/download?format= */
  path?: string;
  /** Имя — из fileName, а не из ответа: у частей сборки сервер даёт всем одно имя part_v{n} */
  ownName?: boolean;
  /** Название детали сборки на языке интерфейса — для текста отказа */
  partName?: string;
};

export type CadDownloadState =
  | { phase: "idle" }
  | { phase: "preparing" }
  | { phase: "loading"; loaded: number; total: number | null }
  | { phase: "error"; message: string };

const IDLE: CadDownloadState = { phase: "idle" };
const states = new Map<string, CadDownloadState>();
const aborts = new Map<string, AbortController>();
const listeners = new Set<() => void>();

export const cadKey = (x: CadTarget) => x.path ?? `${x.conversationId}:${x.version}:${x.format}`;

const set = (key: string, next: CadDownloadState) => {
  if (next.phase === "idle") states.delete(key);
  else states.set(key, next);
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};

export const cadDownloadState = (key: string): CadDownloadState => states.get(key) ?? IDLE;
export const isCadDownloadBusy = (key: string) => {
  const p = cadDownloadState(key).phase;
  return p === "preparing" || p === "loading";
};

/** Текст отказа: по коду ответа сервера (и detail.code для 403), обрыв связи — отдельно */
function errorText(status: number | null, code: string | null, part?: string): string {
  // Отказ по детали сборки: текст свой, на языке интерфейса (ответ сервера приходит только по-русски)
  if (part && code === "part_closed") return t("«{part}» отдельно не отдаётся.", { part });
  if (part && code?.startsWith("part_")) return t("«{part}» нельзя выгрузить отдельным файлом из этой версии. Скачайте сборку целиком.", { part });
  if (status === null) return t("Связь прервалась, файл не скачан.");
  if (status === 401) return t("Войдите снова, чтобы скачать файл.");
  // plan_required (feature=download) — тариф не скачивает; другие 403 — просто нет доступа
  if (status === 403) return code && /^plan_/.test(code) ? t("Скачивание недоступно на тарифе FREE") : t("Нет доступа к этому файлу.");
  if (status === 404) return t("Файла этой версии нет на сервере.");
  if (status === 409) return t("Не удалось подготовить файл.");
  return t("Не удалось скачать файл.");
}

async function detailCode(res: Response): Promise<string | null> {
  try {
    const code = ((await res.json()) as { detail?: { code?: unknown } } | null)?.detail?.code;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

function fileNameOf(res: Response, fallback: string): string {
  const disposition = res.headers.get("content-disposition");
  const star = disposition?.match(/filename\*=(?:UTF-8'')?([^;]+)/i)?.[1];
  const plain = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  try {
    return decodeURIComponent((star ?? plain ?? "").trim()) || fallback;
  } catch {
    return plain?.trim() || fallback;
  }
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Сразу освобождать нельзя: часть браузеров начинает сохранение после click асинхронно
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Начать скачивание; если этот же файл уже качается — ничего не делать */
export async function startCadDownload(target: CadTarget): Promise<void> {
  const key = cadKey(target);
  if (isCadDownloadBusy(key)) return;
  const ctrl = new AbortController();
  aborts.set(key, ctrl);
  set(key, { phase: "preparing" });
  let status: number | null = null;
  let code: string | null = null;
  // Состояние меняет только своё скачивание: после смены аккаунта (abort) или нового запуска того же файла — нет
  const current = () => aborts.get(key) === ctrl;
  const sentToken = getAuthToken();
  try {
    const url = target.path ? `${API_BASE_URL}${target.path}`
      : `${API_BASE_URL}/conversations/${encodeURIComponent(target.conversationId)}/cad/${target.version}/download?format=${encodeURIComponent(target.format)}`;
    const res = await fetch(url, { headers: await authHeaders(), signal: ctrl.signal });
    if (!res.ok) {
      status = res.status;
      code = await detailCode(res);
      throw new Error(`http_${res.status}`);
    }
    // Размер для хода. X-File-Size — размер файла после распаковки: при сжатой отдаче STEP (Content-Encoding: gzip)
    // Content-Length — длина сжатого тела, а читаем мы распакованные байты. Без X-File-Size — Content-Length, но если
    // видна кодировка сжатия или получено больше Content-Length — размер неизвестен, показываем мегабайты.
    const encoding = res.headers.get("content-encoding");
    const length = positive(res.headers.get("content-length"));
    let total = positive(res.headers.get("x-file-size")) ?? (encoding && encoding !== "identity" ? null : length);
    let blob: Blob;
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      let shown = -1;
      if (current()) set(key, { phase: "loading", loaded: 0, total });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        if (total && loaded > total) {
          total = null;
          shown = -1;
        }
        // Обновляем не на каждый кусок: по проценту или по полмегабайта, если размер неизвестен
        const mark = total ? Math.floor((loaded / total) * 100) : Math.floor(loaded / 524_288);
        if (mark !== shown) {
          shown = mark;
          if (current()) set(key, { phase: "loading", loaded, total });
        }
      }
      if (total && loaded < total) throw new Error("short_body");
      blob = new Blob(chunks as BlobPart[], { type: res.headers.get("content-type") ?? "application/octet-stream" });
    } else {
      blob = await res.blob();
    }
    if (!current()) return;
    save(blob, target.ownName && target.fileName ? target.fileName : fileNameOf(res, target.fileName ?? `model_v${target.version}.${target.format === "model_params" ? "json" : target.format}`));
    set(key, IDLE);
  } catch (e) {
    // Отмена (выход из аккаунта, смена пользователя) — без сообщения; состояние уже сброшено
    if (!current() || ctrl.signal.aborted) return;
    // Как в baseQuery: токен истёк или отозван (и не сменился за время запроса) — выходим и просим войти снова.
    // Выход сам сбрасывает скачивания (onAccountChange), сообщения на кнопке не будет — будет окно входа.
    if (status === 401 && sentToken && getAuthToken() === sentToken) {
      set(key, IDLE);
      authStore.signOut();
      authStore.openDialog("login");
      store.dispatch(baseApi.util.resetApiState());
      return;
    }
    // Legal v2: устарели принятые редакции документов — окно повторного принятия, как у остальных запросов
    if (status === 403 && sentToken && code === "legal_reaccept_required") {
      set(key, IDLE);
      authStore.requireReaccept();
      return;
    }
    if (status === null && !(e instanceof TypeError) && !(e instanceof Error && e.message === "short_body")) status = 0;
    set(key, { phase: "error", message: errorText(status, code, target.partName) });
  } finally {
    if (aborts.get(key) === ctrl) aborts.delete(key);
  }
}

function positive(header: string | null): number | null {
  const n = Number(header);
  return header && Number.isFinite(n) && n > 0 ? n : null;
}

export const dismissCadDownloadError = (key: string) => {
  if (cadDownloadState(key).phase === "error") set(key, IDLE);
};

// Вышли из аккаунта или вошли под другим — скачивания прежнего пользователя останавливаем, ошибки забываем
onAccountChange(() => {
  aborts.forEach((c) => c.abort());
  aborts.clear();
  if (!states.size) return;
  states.clear();
  listeners.forEach((l) => l());
});

export function useCadDownload(target: CadTarget | null) {
  const key = target ? cadKey(target) : "";
  const state = useSyncExternalStore(subscribe, () => (key ? cadDownloadState(key) : IDLE));
  const busy = state.phase === "preparing" || state.phase === "loading";
  return {
    state,
    busy,
    start: () => { if (target) void startCadDownload(target); },
    dismiss: () => dismissCadDownloadError(key),
  };
}

const mb = (bytes: number) => (bytes / 1_048_576).toLocaleString(getLocale(), { maximumFractionDigits: bytes < 10_485_760 ? 1 : 0 });

/** до первых байтов — «Готовим файл…», дальше «Скачиваем… 34 %» или «Скачиваем… 12 МБ», если размер неизвестен */
export function progressLabel(state: CadDownloadState): string {
  if (state.phase === "loading" && state.loaded > 0) {
    return state.total
      ? t("Скачиваем… {pct} %", { pct: Math.min(99, Math.floor((state.loaded / state.total) * 100)) })
      : t("Скачиваем… {mb} МБ", { mb: mb(state.loaded) });
  }
  return t("Готовим файл…");
}

/** Для aria-valuenow полосы хода: процент или null */
export const progressPct = (state: CadDownloadState) =>
  state.phase === "loading" && state.total ? Math.min(100, Math.floor((state.loaded / state.total) * 100)) : null;
