import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowLeft, CheckCircle2, Clock, ExternalLink, Loader2, QrCode, Smartphone, TimerOff, XCircle } from "lucide-react";
import Layout from "../../components/Layout";
import { t } from "../../i18n/i18n";
import { useCompleteMockPaymentMutation, useGetBillingPaymentQuery } from "../../api/repository/BillingApi";
import type { Payment, SeatPriceBreakdown } from "../../types/apiTypes/BillingTypes";
import { fmt, rub, rubles } from "../../pricing/format";
import { errorStatus } from "../../api/repository/ListingsApi";

// T179: экран оплаты СБП. На компьютере — QR, на телефоне — кнопка в приложение банка (QR под «Показать QR»).
// Статус — опрос GET /billing/payments/{id} раз в poll_after_s (3 с), пока pending и не истёк expires_at.

type View = "pending" | "succeeded" | "declined" | "expired";

const FAILURE: Record<string, string> = {
  insufficient_funds: "Недостаточно средств на счёте.",
  declined_by_bank: "Банк отклонил платёж.",
  canceled_by_user: "Платёж отменён в приложении банка.",
  expired: "Время на оплату истекло.",
  provider_error: "Ошибка на стороне платёжной системы.",
};

function viewOf(p: Payment, now: number): View {
  if (p.status === "succeeded") return "succeeded";
  if (p.status === "failed" || p.status === "canceled") return p.failure_reason === "expired" ? "expired" : "declined";
  if (p.status === "expired") return "expired";
  if (p.expires_at && new Date(p.expires_at).getTime() <= now) return "expired";
  return "pending";
}

function useIsMobile(): boolean {
  const query = "(max-width: 767px)";
  const ua = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return ua || narrow;
}

function QrImage({ payload }: { payload: string }) {
  const [src, setSrc] = useState<{ payload: string; url: string } | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(payload, { width: 512, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => { if (alive) setSrc({ payload, url }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [payload]);
  const url = src?.payload === payload ? src.url : null;
  return (
    <div className="mx-auto flex h-60 w-60 items-center justify-center rounded-2xl bg-white p-3 ring-1 ring-line">
      {url ? <img data-testid="pay-qr" src={url} alt={t("QR-код для оплаты через СБП")} className="h-full w-full [image-rendering:pixelated]" />
        : <Loader2 className="h-6 w-6 animate-spin text-muted" />}
    </div>
  );
}

function Countdown({ until, now }: { until: string; now: number }) {
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return <p data-testid="pay-countdown" className="mt-3 text-center text-sm text-muted">{t("Ссылка действует ещё {time}", { time: `${mm}:${ss}` })}</p>;
}

function titleOf(p: Payment): string {
  if (p.title) return p.title;
  if (p.product === "generation_pack") return t("Пакет генераций");
  if (p.product === "addon") return t("Дополнительные места в «Бюро»: {n}", { n: fmt(p.quantity ?? 1) });
  return t("Тариф {plan}", { plan: (p.plan ?? "").toUpperCase() });
}

function MockControls({ id }: { id: string }) {
  const [complete, { isLoading }] = useCompleteMockPaymentMutation();
  const b = "flex-1 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-60";
  return (
    <div data-testid="pay-mock" className="mt-5 rounded-2xl bg-warning-soft p-3 text-xs text-ink">
      <p>{t("Тестовый режим: деньги не списываются.")}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={isLoading} onClick={() => complete({ id, status: "succeeded" })} className={`${b} bg-accent-strong text-white`}>{t("Завершить тестовую оплату")}</button>
        <button type="button" disabled={isLoading} onClick={() => complete({ id, status: "failed" })} className={`${b} bg-panel-2 text-ink`}>{t("Отклонить")}</button>
      </div>
    </div>
  );
}

/** T179 (#160), п. 9.5 оферты: как посчитана сумма доп. мест «Бюро» — из ответа сервера */
function SeatBreakdown({ b }: { b: SeatPriceBreakdown }) {
  const full = rub(b.price_full_kopecks / 100);
  return (
    <p data-testid="pay-seat-breakdown" data-prorated={b.prorated ? "1" : "0"} className="mt-2 rounded-xl bg-panel px-3 py-2 text-xs text-ink-2">
      {b.prorated
        ? t("Пропорционально оставшимся дням (п. 9.5 оферты): {full} × {q} × {d} / {p} = {sum}", { full, q: fmt(b.quantity), d: fmt(b.days_left), p: fmt(b.period_days), sum: rub(b.amount_kopecks / 100) })
        : t("Полный период: {full} × {q} = {sum}", { full, q: fmt(b.quantity), sum: rub(b.amount_kopecks / 100) })}
    </p>
  );
}

export default function PayPage() {
  const { id = "" } = useParams();
  const mobile = useIsMobile();
  const [now, setNow] = useState(() => Date.now());
  const [showQr, setShowQr] = useState(false);
  const [interval, setIntervalMs] = useState(3000);
  const first = useGetBillingPaymentQuery(id, { skip: !id, pollingInterval: interval, skipPollingIfUnfocused: false });
  const p = first.data;
  const view = p ? viewOf(p, now) : null;
  // pending — раз в poll_after_s; QR истёк по часам, а сервер ещё pending — реже (вдруг деньги всё же пришли);
  // конечный статус — опрос выключен
  const want = !p ? 3000 : p.status !== "pending" ? 0 : view === "pending" ? Math.max(1, p.poll_after_s ?? 3) * 1000 : 10000;
  if (want !== interval) setIntervalMs(want);

  useEffect(() => {
    if (view !== "pending") return;
    const h = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(h);
  }, [view]);

  const amount = p ? rubles(p.amount_kopecks, p.amount_rub) : 0;
  const qr = p?.sbp?.qr_payload ?? null;
  const deeplink = p?.sbp?.deeplink ?? qr;
  const notFound = first.isError && errorStatus(first.error) === 404;

  return (
    <Layout title={t("Оплата")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-12 sm:px-6">
        <div className="mx-auto max-w-md pt-6 sm:pt-10">
          <Link to="/account/plan" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.7} />{t("К тарифам")}
          </Link>

          {first.isLoading && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}
          {first.isError && !p && (
            <p role="alert" className="mt-8 rounded-2xl bg-warning-soft p-4 text-sm text-ink">
              {notFound ? t("Платёж не найден.") : t("Не удалось загрузить платёж. Обновите страницу.")}
            </p>
          )}

          {p && view && (
            <section data-testid="pay-screen" data-state={view} className="mt-5 rounded-3xl bg-card p-6 ring-1 ring-line/70">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-muted">{t("Оплата через СБП")}</p>
                  <h1 className="mt-0.5 text-lg font-medium tracking-tight text-ink [overflow-wrap:anywhere]">{titleOf(p)}</h1>
                </div>
                <p data-testid="pay-amount" className="shrink-0 text-xl font-semibold tabular-nums text-ink">{rub(amount)}</p>
              </div>
              {p.price_breakdown && <SeatBreakdown b={p.price_breakdown} />}

              {view === "pending" && (
                <div className="mt-5" role="status" aria-live="polite">
                  <p data-testid="pay-status" className="flex items-center justify-center gap-2 text-sm font-medium text-ink">
                    <Loader2 className="h-4 w-4 animate-spin text-accent" />{t("Ожидаем оплату")}
                  </p>
                  {mobile ? (
                    <>
                      {deeplink && (
                        <a data-testid="pay-deeplink" href={deeplink} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-accent-strong px-4 py-3 text-sm font-medium text-white hover:bg-accent-strong-hover">
                          <Smartphone className="h-4 w-4" strokeWidth={1.8} />{t("Открыть приложение банка")}
                        </a>
                      )}
                      <p className="mt-2 text-center text-xs text-muted">{t("Выберите банк и подтвердите платёж. Затем вернитесь на эту страницу — статус обновится сам.")}</p>
                      {qr && (
                        <button type="button" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr} className="mx-auto mt-3 flex items-center gap-1.5 text-sm font-medium text-accent-text hover:underline">
                          <QrCode className="h-4 w-4" strokeWidth={1.8} />{showQr ? t("Скрыть QR-код") : t("Показать QR-код")}
                        </button>
                      )}
                      {qr && showQr && <div className="mt-3"><QrImage payload={qr} /></div>}
                    </>
                  ) : (
                    <>
                      {qr ? <div className="mt-4"><QrImage payload={qr} /></div> : <p className="mt-4 text-center text-sm text-muted">{t("QR-код готовится…")}</p>}
                      <p className="mt-3 text-center text-sm text-ink-2">{t("Отсканируйте QR-код камерой телефона или в приложении банка и подтвердите платёж.")}</p>
                      {deeplink && (
                        <a href={deeplink} target="_blank" rel="noopener noreferrer" className="mx-auto mt-2 flex w-fit items-center gap-1.5 text-xs text-accent-text hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />{t("Открыть ссылку СБП")}
                        </a>
                      )}
                    </>
                  )}
                  {p.expires_at && <Countdown until={p.expires_at} now={now} />}
                  {p.provider === "mock" && <MockControls id={p.id} />}
                </div>
              )}

              {view === "succeeded" && (
                <div className="mt-6 text-center" role="status">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-success" strokeWidth={1.6} />
                  <p data-testid="pay-status" className="mt-3 text-lg font-medium text-ink">{t("Оплачено")}</p>
                  <p className="mt-1 text-sm text-muted">{p.plan_applied || p.product !== "plan" ? t("Спасибо! Покупка уже действует.") : t("Спасибо! Подключаем тариф — это займёт до минуты.")}</p>
                  {p.autorenew && <p className="mt-1 text-xs text-muted">{t("Автопродление включено. Отключить можно в кабинете.")}</p>}
                  {p.receipt?.url && <a href={p.receipt.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-accent-text hover:underline">{t("Чек")}</a>}
                  <Link to="/account/plan" className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-strong-hover">{t("Перейти в кабинет")}</Link>
                </div>
              )}

              {view === "declined" && (
                <div className="mt-6 text-center" role="alert">
                  <XCircle className="mx-auto h-12 w-12 text-danger" strokeWidth={1.6} />
                  <p data-testid="pay-status" className="mt-3 text-lg font-medium text-ink">{t("Платёж отклонён")}</p>
                  <p className="mt-1 text-sm text-muted">{t(FAILURE[p.failure_reason ?? ""] ?? FAILURE.provider_error)} {t("Деньги не списаны.")}</p>
                  <Link to="/account/plan" className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-strong-hover">{t("Попробовать снова")}</Link>
                </div>
              )}

              {view === "expired" && (
                <div className="mt-6 text-center" role="status">
                  <TimerOff className="mx-auto h-12 w-12 text-warning" strokeWidth={1.6} />
                  <p data-testid="pay-status" className="mt-3 text-lg font-medium text-ink">{t("Время на оплату истекло")}</p>
                  <p className="mt-1 text-sm text-muted">{t("Если деньги всё же списались, статус обновится в течение нескольких минут. Иначе создайте новый платёж.")}</p>
                  <Link to="/account/plan" className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-strong-hover">
                    <Clock className="h-4 w-4" strokeWidth={1.8} />{t("Создать новый платёж")}
                  </Link>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </Layout>
  );
}
