import { useEffect } from "react";
import { useAuth } from "../../auth/authStore";
import { readLegacyListings, removeLegacyListing } from "../../modelplace/listingStore";
import { listingsApi } from "../../api/repository/ListingsApi";
import { store } from "../../store/store";
import { getLang } from "../../i18n/i18n";

let running = false;

// Временные ошибки (нет связи, 5xx, 429) — заявка остаётся в браузере и уйдёт при следующем заходе.
const isTemporary = (status: unknown) =>
  status === "FETCH_ERROR" || status === "TIMEOUT_ERROR" || status === 401 || status === 429 || (typeof status === "number" && status >= 500);

/** Переносит заявки, сохранённые раньше в браузере (zapusk.listings), на сервер после входа. */
async function syncLegacyListings() {
  if (running) return;
  const legacy = readLegacyListings();
  if (!legacy.length) return;
  running = true;
  let sent = 0;
  try {
    for (const l of legacy) {
      const res = await store.dispatch(
        listingsApi.endpoints.createListing.initiate({
          conversation_id: l.conversationId,
          version: l.version,
          title: (l.title ?? "").trim().slice(0, 120),
          description: (l.description ?? "").slice(0, 5000),
          license: l.license ?? "personal",
          price_rub: Math.max(0, Math.round(Number(l.price) || 0)),
          lang: getLang(),
        }),
      );
      if ("data" in res) {
        sent += 1;
        removeLegacyListing(l.conversationId);
        continue;
      }
      const status = (res.error as { status?: unknown })?.status;
      if (isTemporary(status)) continue;
      // 409 listing_exists — заявка уже на сервере; прочие 4xx (объект удалён, нет STL, неверные поля) не исправить автоматически.
      removeLegacyListing(l.conversationId);
    }
  } finally {
    running = false;
  }
  if (sent) store.dispatch(listingsApi.util.invalidateTags(["Listings"]));
}

export default function ListingsSync() {
  const { token } = useAuth();
  useEffect(() => {
    if (token) void syncLegacyListings();
  }, [token]);
  return null;
}
