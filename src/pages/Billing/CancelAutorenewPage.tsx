import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellOff, CheckCircle2 } from "lucide-react";
import Layout from "../../components/Layout";
import { getLocale, t } from "../../i18n/i18n";
import { useCancelAutorenewByTokenMutation } from "../../api/repository/BillingApi";
import { errorCode, errorStatus } from "../../api/repository/ListingsApi";

// T179: /billing/cancel?token=… — ссылка из письма за 3 дня до автосписания. Вход не нужен.
// Отключаем только по нажатию кнопки: почтовые сканеры открывают ссылки сами и не должны отменять подписку.

const date = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" });

export default function CancelAutorenewPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [cancel, { isLoading, data, error }] = useCancelAutorenewByTokenMutation();
  const [tried, setTried] = useState(false);
  const code = error ? errorCode(error) : undefined;
  const status = error ? errorStatus(error) : undefined;

  const errText = !error ? null
    : code === "billing_disabled" ? t("Управление подпиской сейчас недоступно. Попробуйте позже.")
      : status === 404 || status === 410 || code === "bad_token" || code === "invalid_token" || code === "token_expired" || status === 400 ? t("Ссылка недействительна или устарела. Отключите автопродление в кабинете.")
        : t("Не удалось отключить автопродление. Попробуйте ещё раз или отключите его в кабинете.");

  return (
    <Layout title={t("Автопродление")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-md pt-8 sm:pt-12">
          <section data-testid="cancel-autorenew" className="rounded-3xl bg-card p-6 text-center ring-1 ring-line/70">
            {data?.canceled ? (
              <div role="status">
                <CheckCircle2 className="mx-auto h-12 w-12 text-success" strokeWidth={1.6} />
                <h1 className="mt-3 text-lg font-medium text-ink">{data.already ? t("Автопродление уже было отключено") : t("Автопродление отключено")}</h1>
                <p className="mt-1 text-sm text-muted">
                  {data.period_end ? t("Тариф {plan} действует до {date}. Больше списаний не будет.", { plan: data.plan_title ?? (data.plan ?? "").toUpperCase(), date: date(data.period_end) })
                    : t("Больше списаний не будет.")}
                </p>
              </div>
            ) : (
              <>
                <BellOff className="mx-auto h-10 w-10 text-accent" strokeWidth={1.6} />
                <h1 className="mt-3 text-lg font-medium text-ink">{t("Отключить автопродление?")}</h1>
                <p className="mt-1 text-sm text-muted">{t("Тариф продолжит действовать до конца оплаченного периода, следующего списания не будет.")}</p>
                {!token ? (
                  <p role="alert" className="mt-4 text-sm text-danger">{t("В ссылке нет кода. Откройте ссылку из письма целиком или отключите автопродление в кабинете.")}</p>
                ) : (
                  <button type="button" data-testid="cancel-autorenew-submit" disabled={isLoading} onClick={() => { setTried(true); cancel(token); }}
                    className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-accent-strong-hover disabled:opacity-60">
                    {isLoading ? t("Отключаем…") : t("Отключить автопродление")}
                  </button>
                )}
                {tried && errText && <p role="alert" className="mt-3 text-sm text-danger">{errText}</p>}
              </>
            )}
            <Link to="/account/plan" className="mt-5 inline-block text-sm text-accent-text hover:underline">{t("Перейти в кабинет")}</Link>
          </section>
        </div>
      </main>
    </Layout>
  );
}
