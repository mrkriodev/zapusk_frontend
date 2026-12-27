import { useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag, Store } from "lucide-react";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { useCancelPurchaseRequestMutation, useGetMyPurchaseRequestsQuery } from "../../api/repository/ModelplaceApi";
import { PURCHASE_STATUS, fmtDate, licenseLabel } from "../../modelplace/catalog";
import { authStore, useAuth } from "../../auth/authStore";
import { getLang, t } from "../../i18n/i18n";

/** «Запросы на покупку» в профиле — мои исходящие запросы лицензий. */
export default function MyPurchases() {
  const { token } = useAuth();
  const { data, isLoading, isError, refetch } = useGetMyPurchaseRequestsQuery(getLang(), { skip: !token });
  const [cancel] = useCancelPurchaseRequestMutation();
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const items = data ?? [];

  const onCancel = async (id: string) => {
    setPending(id);
    setFailed(null);
    try {
      await cancel(id).unwrap();
    } catch {
      setFailed(id);
    } finally {
      setPending(null);
    }
  };

  return (
    <Layout liftContent={false}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h1 className={ACCOUNT_H1}>{t("Запросы на покупку")}</h1>
          <p className={ACCOUNT_INTRO}>{t("Запросы лицензий на модели из Моделплейса. Автор получает запрос в уведомлениях и отвечает через платформу.")}</p>

          {!token && (
            <div className="mt-6 rounded-2xl bg-panel p-5 text-sm text-ink-2">
              {t("Войдите в аккаунт, чтобы увидеть свои запросы.")}{" "}
              <button type="button" onClick={() => authStore.openDialog("login")} className="font-medium text-accent-text hover:underline">{t("Войти")}</button>
            </div>
          )}
          {token && isLoading && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}
          {isError && (
            <p role="alert" className="mt-6 text-sm text-danger">
              {t("Не удалось загрузить запросы.")}{" "}
              <button type="button" onClick={() => refetch()} className="underline">{t("Повторить")}</button>
            </p>
          )}
          {token && data && items.length === 0 && (
            <div className="mt-10 flex flex-col items-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><ShoppingBag className="h-6 w-6" strokeWidth={1.6} /></span>
              <p className="mt-4 text-lg font-medium text-ink">{t("Запросов пока нет")}</p>
              <Link to="/modelplace" className="mt-4 flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
                <Store className="h-4 w-4" strokeWidth={1.7} />
                {t("Открыть Моделплейс")}
              </Link>
            </div>
          )}
          {items.length > 0 && (
            <ul className="mt-6 space-y-3">
              {items.map((r) => {
                const st = PURCHASE_STATUS[r.status] ?? { label: r.status, tone: "bg-panel-2 text-ink-2" };
                return (
                  <li key={r.id} className="rounded-2xl bg-panel p-4">
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                      <Link to={`/modelplace/${encodeURIComponent(r.listing_id)}`} className="min-w-0 flex-1 break-words font-medium text-ink hover:text-accent-text">{r.listing_title || t("Модель")}</Link>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${st.tone}`}>{t(st.label)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {licenseLabel(r.license)}
                      {r.units ? ` · ${t("{n} шт.", { n: r.units })}` : ""} · {fmtDate(r.created_at)}
                    </p>
                    {r.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{r.comment}</p>}
                    {r.status === "new" && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                        <button type="button" disabled={pending !== null} aria-busy={pending === r.id || undefined} onClick={() => void onCancel(r.id)}
                          aria-describedby={failed === r.id ? `cancel-error-${r.id}` : undefined}
                          className="rounded-full bg-card px-3.5 py-1.5 text-xs font-medium text-ink ring-1 ring-line hover:bg-panel-2 disabled:opacity-60">
                          {pending === r.id ? t("Отменяем…") : failed === r.id ? t("Повторить") : t("Отменить запрос")}
                        </button>
                        {failed === r.id && (
                          <p id={`cancel-error-${r.id}`} role="alert" className="text-xs text-danger">{t("Не удалось отменить запрос. Попробуйте ещё раз.")}</p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>
    </Layout>
  );
}
