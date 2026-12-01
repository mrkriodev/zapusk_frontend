import type { ListingLicense } from "../types/apiTypes/ListingTypes";

export type { ListingLicense };

// Заявки в Моделплейс живут на сервере (POST /listings). Раньше, до появления ручек, они сохранялись
// в этом браузере (localStorage «zapusk.listings»). Здесь — чтение и очистка этих старых заявок:
// после входа ListingsSync отправляет их на сервер и удаляет из браузера.
export type LegacyListing = {
  conversationId: string;
  version: number;
  title: string;
  description: string;
  license: ListingLicense;
  price: number;
  status?: string;
  submittedAt?: string;
};

const STORAGE_KEY = "zapusk.listings";

export function readLegacyListings(): LegacyListing[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, LegacyListing>) : {};
    if (!parsed || typeof parsed !== "object") return [];
    return Object.values(parsed).filter((l) => l && typeof l.conversationId === "string" && Number.isFinite(l.version));
  } catch {
    return [];
  }
}

export function removeLegacyListing(conversationId: string) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, LegacyListing>) : {};
    delete parsed[conversationId];
    if (Object.keys(parsed).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

// Пользователь без входа нажал «Разместить в Моделплейсе»: открываем окно входа и запоминаем объект,
// чтобы после входа сразу открыть окно размещения.
const INTENT_KEY = "zapusk.publishAfterLogin";

export const rememberPublishIntent = (conversationId: string) => {
  try {
    sessionStorage.setItem(INTENT_KEY, conversationId);
  } catch {
    /* sessionStorage недоступен */
  }
};

export const peekPublishIntent = (): string | null => {
  try {
    return sessionStorage.getItem(INTENT_KEY);
  } catch {
    return null;
  }
};

export const clearPublishIntent = () => {
  try {
    sessionStorage.removeItem(INTENT_KEY);
  } catch {
    /* sessionStorage недоступен */
  }
};

export const LICENSES: { value: ListingLicense; label: string; hint: string }[] = [
  { value: "personal", label: "Личное использование", hint: "Покупатель печатает модель для себя" },
  { value: "commercial", label: "Коммерческое", hint: "Можно заказать серийную партию на Фабрике" },
  { value: "exclusive", label: "Исключительные права", hint: "Права переходят покупателю, модель снимается с продажи" },
];
