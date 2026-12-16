import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { useGetCapabilitiesQuery } from "../api/repository/FemApi";
import { getLang, t } from "../i18n/i18n";
import type { ExportHint } from "./api";

/** Кнопки C6 — только если сервер включил LAB_EXPORT_PACKAGE_ENABLED (features.export_package в GET /capabilities).
 *  Старый сервер поля не отдаёт, пока /capabilities не ответил — кнопок нет: работает прежний переход на Фабрику */
export function useExportPackageEnabled(): boolean {
  const caps = useGetCapabilitiesQuery();
  return caps.data?.features?.export_package === true;
}

export type ExportError = { status?: unknown; code?: string; message?: string; research?: { mode?: string; message?: string | null } };

export function exportError(e: unknown): ExportError {
  const err = e as FetchBaseQueryError;
  const detail = (err?.data as { detail?: unknown } | null | undefined)?.detail;
  const d = detail && typeof detail === "object" ? detail as { code?: string; message?: string; research?: ExportError["research"] } : undefined;
  return { status: err?.status, code: d?.code, message: d?.message, research: d?.research };
}

/** 404 без detail.code — ручки нет: флаг сервера выключили (или старый сервер) */
export const isFeatureOff = (e: ExportError) => e.status === 404 && (!e.code || e.code === "feature_disabled");

/** Сообщения сервера — на русском: в русском интерфейсе показываем их как пояснение, в en/zh — только свои тексты */
export const serverNote = (message?: string | null) => (getLang() === "ru" && message ? message : null);

export type ErrorText = { text: string; note?: string | null; plan?: boolean };

export function packageErrorText(e: ExportError): ErrorText {
  if (e.status === 401) return { text: t("Войдите в аккаунт, чтобы скачать пакет с паспортом.") };
  // как у обычного скачивания (T118)
  if (e.status === 403) return { text: t("Скачивание недоступно на тарифе FREE"), plan: e.code === "plan_required" };
  if (e.code === "export_files_not_found") return { text: t("У этой версии нет файлов модели для пакета.") };
  if (e.code === "export_build_failed" || e.status === 503) return { text: t("Не удалось собрать пакет. Попробуйте ещё раз.") };
  if (isFeatureOff(e)) return { text: t("Пакет с паспортом сейчас недоступен.") };
  if (e.status === "FETCH_ERROR" || e.status === "TIMEOUT_ERROR") return { text: t("Нет связи с сервером. Попробуйте ещё раз.") };
  return { text: t("Не удалось скачать пакет. Попробуйте ещё раз.") };
}

export function handoffErrorText(e: ExportError): ErrorText {
  if (e.status === 401) return { text: t("Войдите в аккаунт, чтобы отправить модель на Фабрику.") };
  if (e.status === 403) return { text: t("Отправка на Фабрику доступна на платном тарифе."), plan: true };
  if (e.code === "factory_not_allowed") return { text: t("Это изделие нельзя отправить на Фабрику: для ответственного изделия в универсальном режиме отправка закрыта."), note: serverNote(e.message) };
  if (e.code === "export_files_not_found") return { text: t("У этой версии нет файлов модели для пакета.") };
  // 503 handoff_not_configured — на сервере не задан секрет токена; пакет при этом скачивается
  if (e.code === "handoff_not_configured" || e.status === 503) return { text: t("Отправка на Фабрику временно недоступна. Пакет с паспортом можно скачать.") };
  if (e.status === 404) return { text: t("Объект или версия модели не найдены. Обновите страницу.") };
  if (e.status === "FETCH_ERROR" || e.status === "TIMEOUT_ERROR") return { text: t("Нет связи с сервером. Попробуйте ещё раз.") };
  return { text: t("Не удалось отправить модель на Фабрику. Попробуйте ещё раз.") };
}

// Пометка экспортного контроля из ответа handoff — для блока «Объект для заказа» на Фабрике (переживает перезагрузку вкладки)
const key = (conversationId: string, version: number) => `zapusk.handoff.${conversationId}.${version}`;

export type StoredHandoff = { export: ExportHint; token: string };

export function rememberHandoff(conversationId: string, version: number, value: StoredHandoff) {
  try { sessionStorage.setItem(key(conversationId, version), JSON.stringify(value)); } catch { /* приватный режим */ }
}

/** Токен из factory_url: /factory?object=…&version=…#handoff=<токен> */
export function handoffToken(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, "")).get("handoff");
}

export function readHandoff(conversationId: string, version: number, token: string | null): StoredHandoff | null {
  if (!token) return null;
  try {
    const raw = sessionStorage.getItem(key(conversationId, version));
    const value = raw ? JSON.parse(raw) as StoredHandoff : null;
    return value && value.token === token ? value : null;
  } catch {
    return null;
  }
}
