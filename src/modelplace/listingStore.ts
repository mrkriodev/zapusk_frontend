import { useSyncExternalStore } from "react";

// Заявки на размещение моделей в Моделплейсе. Ручек Моделплейса на сервере пока нет,
// поэтому заявки хранятся в этом браузере (localStorage). Когда backend появится — заменить на API.
// По ТЗ (раздел 6, решение 17) модель попадает в каталог только после проверки: статус «на проверке».
export type ListingLicense = "personal" | "commercial" | "exclusive";
export type ListingStatus = "review";

export type Listing = {
  conversationId: string;
  version: number;
  title: string;
  description: string;
  license: ListingLicense;
  price: number;
  status: ListingStatus;
  submittedAt: string;
};

type Listings = Record<string, Listing>;

const STORAGE_KEY = "zapusk.listings";

function read(): Listings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Listings) : {};
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

let current: Listings = read();
const listeners = new Set<() => void>();

function save(next: Listings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  current = next;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const useListings = () => useSyncExternalStore(subscribe, () => current);

export const submitListing = (listing: Omit<Listing, "status" | "submittedAt">) =>
  save({ ...current, [listing.conversationId]: { ...listing, status: "review", submittedAt: new Date().toISOString() } });

export const withdrawListing = (conversationId: string) => {
  const next = { ...current };
  delete next[conversationId];
  save(next);
};

export const LICENSES: { value: ListingLicense; label: string; hint: string }[] = [
  { value: "personal", label: "Личное использование", hint: "Покупатель печатает модель для себя" },
  { value: "commercial", label: "Коммерческое", hint: "Можно заказать серийную партию на Фабрике" },
  { value: "exclusive", label: "Исключительные права", hint: "Права переходят покупателю, модель снимается с продажи" },
];
