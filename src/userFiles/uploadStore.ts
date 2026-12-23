import { useMemo, useSyncExternalStore } from "react";
import { onAccountChange } from "../auth/authStore";
import type { Upload } from "./uploads";

// Загрузки в задачи проекта живут дольше карточки задачи: закрыли карточку — файл догружается, ход виден на вкладке
// «Файлы» и в карточке, если открыть её снова. Отменяются кнопкой у строки, при выходе из аккаунта и при закрытии
// вкладки браузера (тогда сначала спрашиваем — beforeunload). Модуль грузится только с вкладкой «Файлы» и карточкой.

export type Scope = { projectId: string; taskId?: string };
export type ScopedUpload = Upload & Scope;

let items: ScopedUpload[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};

const same = (u: Scope, s: Scope) => u.projectId === s.projectId && (u.taskId ?? "") === (s.taskId ?? "");

/** Поменять загрузки одной области (проект + задача); остальные не трогаем */
export function updateScoped({ projectId, taskId }: Scope, fn: (prev: Upload[]) => Upload[]) {
  const scope = { projectId, taskId };
  const mine = items.filter((u) => same(u, scope));
  const next = fn(mine).map((u) => ({ ...u, ...scope }));
  items = [...items.filter((u) => !same(u, scope)), ...next];
  emit();
}

/** Загрузки задачи (taskId) или все загрузки в задачи проекта (без taskId, для вкладки «Файлы») */
export function useScopedUploads(scope: Scope | null, anyTask = false): ScopedUpload[] {
  const all = useSyncExternalStore(subscribe, () => items);
  const pid = scope?.projectId;
  const tid = scope?.taskId;
  return useMemo(() => (pid ? all.filter((u) => u.projectId === pid && (anyTask ? Boolean(u.taskId) : (u.taskId ?? "") === (tid ?? ""))) : []), [all, pid, tid, anyTask]);
}

// Пока что-то грузится — браузер спросит перед закрытием вкладки или перезагрузкой
let localBusy = 0;
const busy = () => localBusy > 0 || items.some((u) => u.state === "uploading");
/** Загрузка вне хранилища (вкладка «Файлы», «Мои файлы») тоже держит предупреждение; вернуть — функция-отпуск */
export function holdUnload(): () => void {
  localBusy += 1;
  let done = false;
  return () => { if (!done) { done = true; localBusy -= 1; } };
}
export function unloadGuard(event: BeforeUnloadEvent) {
  if (!busy()) return;
  event.preventDefault();
  event.returnValue = "";
}
if (typeof window !== "undefined") window.addEventListener("beforeunload", unloadGuard);

// Вышли из аккаунта или вошли под другим — чужие загрузки останавливаем и забываем
onAccountChange(() => {
  if (!items.length) return;
  items.forEach((u) => u.abort?.());
  items = [];
  emit();
});
