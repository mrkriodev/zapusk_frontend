import { useEffect, useSyncExternalStore } from "react";
import { API_BASE_URL } from "../api/baseApi";
import { getLang, subscribeLang, type Lang } from "../i18n/i18n";

// Глоссарий параметров генерации для подсказок «i» (T76).
// GET /params/glossary?lang=ru|en|zh → { version, items: { key: { label?, text, unit, typical, default, sources } } }.
// Ответ кэшируется в localStorage по языку и перепроверяется через If-None-Match (ETag по version):
// один раз за сессию на язык и при каждой смене языка сайта.

export interface GlossarySource { registry_id: string; title?: string | null }
export interface GlossaryItem {
  label?: string | null;
  text: string;
  unit?: string | null;
  typical?: string | null;
  default?: string | null;
  sources?: GlossarySource[];
}
export interface Glossary { version: string; items: Record<string, GlossaryItem> }

const STORAGE_PREFIX = "zapusk.paramGlossary.";
const memory: Partial<Record<Lang, Glossary>> = {};
const fresh = new Set<Lang>();
const inflight: Partial<Record<Lang, Promise<void>>> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function readStored(lang: Lang): { etag: string | null; data: Glossary } | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + lang) ?? "null");
    return value && value.data && typeof value.data.items === "object" ? value : null;
  } catch {
    return null;
  }
}

function isGlossary(value: unknown): value is Glossary {
  return Boolean(value) && typeof value === "object" && typeof (value as Glossary).items === "object" && (value as Glossary).items !== null;
}

/** Загрузить или перепроверить глоссарий языка. Ошибка сети не ломает интерфейс: «i» просто не появляются. */
export function loadGlossary(lang: Lang = getLang(), force = false): Promise<void> {
  if (!force && fresh.has(lang)) return Promise.resolve();
  if (inflight[lang]) return inflight[lang];
  const stored = readStored(lang);
  if (stored && !memory[lang]) {
    memory[lang] = stored.data;
    emit();
  }
  const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": lang };
  if (stored?.etag) headers["If-None-Match"] = stored.etag;
  const request = fetch(`${API_BASE_URL}/params/glossary?lang=${lang}`, { headers, cache: "no-cache" })
    .then(async (response) => {
      if (response.status === 304 && stored) {
        fresh.add(lang);
        return;
      }
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (!isGlossary(data)) return;
      memory[lang] = data;
      fresh.add(lang);
      const etag = response.headers.get("ETag") ?? (data.version ? `"${data.version}"` : null);
      try {
        localStorage.setItem(STORAGE_PREFIX + lang, JSON.stringify({ etag, data }));
      } catch {
        /* хранилище недоступно — остаётся кэш в памяти */
      }
      emit();
    })
    .catch(() => undefined)
    .finally(() => { delete inflight[lang]; });
  inflight[lang] = request;
  return request;
}

// Смена языка сайта — перезапрос глоссария на новом языке
subscribeLang(() => {
  if (listeners.size) void loadGlossary(getLang(), true);
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Глоссарий на языке сайта (null, пока не загружен). Загрузка начинается при первом использовании — вместе с Лабораторией. */
export function useParamGlossary(): Glossary | null {
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const glossary = useSyncExternalStore(subscribe, () => memory[lang] ?? null);
  useEffect(() => { void loadGlossary(lang); }, [lang]);
  return glossary;
}

const warned = new Set<string>();

/**
 * Запись глоссария для поля: сначала `product.field`, потом общий `field`.
 * Ключа нет — null (кнопка «i» не показывается) и предупреждение в консоль, чтобы новый параметр не остался без описания.
 */
export function glossaryEntry(glossary: Glossary | null, key: string, product?: string | null, warn = true): GlossaryItem | null {
  if (!glossary || !key) return null;
  const item = (product && glossary.items[`${product}.${key}`]) || glossary.items[key];
  if (item?.text) return item;
  const id = product ? `${product}.${key}` : key;
  if (warn && !warned.has(id)) {
    warned.add(id);
    console.warn(`[param-glossary] нет описания параметра «${id}» (версия ${glossary.version})`);
  }
  return null;
}
