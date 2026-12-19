import { useCallback, useEffect, useState } from "react";
import { ApiError, api, buildPath } from "../../../api";
import { SPEC_REVISIONS_PATH, type SpecRevisionItem, type SpecRevisionList } from "../../../spec";

const PAGE = 50;
const toApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(0, "unknown", String(e)));

/** Ревизии ТЗ от новых к старым; «Показать ещё» — курсор before (next_before) */
export function useRevisions() {
  const [items, setItems] = useState<SpecRevisionItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    api<SpecRevisionList>(buildPath(SPEC_REVISIONS_PATH, { limit: PAGE }))
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setCursor(r.next_before);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(toApiError(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tick]);

  const more = useCallback(() => {
    if (!cursor) return;
    setLoading(true);
    setError(null);
    api<SpecRevisionList>(buildPath(SPEC_REVISIONS_PATH, { limit: PAGE, before: cursor }))
      .then((r) => {
        setItems((prev) => [...prev, ...r.items]);
        setCursor(r.next_before);
      })
      .catch((e: unknown) => setError(toApiError(e)))
      .finally(() => setLoading(false));
  }, [cursor]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setTick((t) => t + 1);
  }, []);

  return { items, loading, error, more: cursor ? more : null, retry };
}
