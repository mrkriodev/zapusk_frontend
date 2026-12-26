import { useState } from "react";
import CadDownloadButton from "../cadDownload/CadDownloadButton";
import type { CadDownloadFormat } from "../types/apiTypes/CadTypes";
import { CreditCard, Download, LogIn } from "lucide-react";
import { authStore, useAuth } from "../auth/authStore";
import { getLocale, t } from "../i18n/i18n";
import { useCompleteMockPaymentMutation } from "../api/repository/BillingApi";
import { useDownloadPurchase } from "./useDownloadPurchase";
import { useCreateDownloadPaymentMutation, useGetPaymentQuery, type ProductPayment } from "../api/repository/PurchaseApi";

const isCadFormat = (f: string): f is CadDownloadFormat => f === "stl" || f === "step" || f === "3mf";

// Тарифы v2: на FREE версию модели можно купить для скачивания (99 ₽ за версию, повторно — бесплатно).
// Видно только в сборке с VITE_BILLING_ENABLED=1, при billing_enabled на сервере и download_purchase в GET /account/plans.

const rub = (n: number) => t("{n} ₽", { n: n.toLocaleString(getLocale()) });
const btn = "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60";
const primary = `${btn} bg-accent-strong text-white enabled:hover:bg-accent-strong-hover`;
const secondary = `${btn} bg-panel-2 text-ink enabled:hover:bg-panel-3`;

const errCode = (e: unknown) => (e as { data?: { detail?: { code?: string } | string } })?.data?.detail;

type State = { kind: "idle" } | { kind: "pending"; payment: ProductPayment } | { kind: "owned"; note: string } | { kind: "error"; text: string };

/** Кнопка «Купить за 99 ₽» и скачивание купленной версии */
export default function DownloadPurchase({ conversationId, version, compact }: {
  conversationId: string;
  version: number;
  compact?: boolean;
}) {
  const purchase = useDownloadPurchase();
  const { token } = useAuth();
  const [create, created] = useCreateDownloadPaymentMutation();
  const [complete, completed] = useCompleteMockPaymentMutation();
  const [state, setState] = useState<State>({ kind: "idle" });
  const pendingId = state.kind === "pending" && purchase?.provider !== "mock" ? state.payment.id : null;
  // Реальный провайдер: ждём подтверждения оплаты на его странице
  const status = useGetPaymentQuery(pendingId ?? "", { skip: !pendingId, pollingInterval: 3000 });
  if (!purchase) return null;
  const { info, provider } = purchase;
  const formats = (info.formats?.length ? info.formats : ["stl"]).map((f) => f.toLowerCase());
  const owned = state.kind === "owned" || (pendingId && status.data?.status === "succeeded");

  if (owned) {
    return (
      <div data-testid="download-purchased" className="mt-2 space-y-2">
        <p className="text-center text-xs text-muted">{state.kind === "owned" ? state.note : t("Версия куплена — скачивание бесплатно.")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {formats.map((f) => (
            <CadDownloadButton key={f} testId={`download-purchased-${f}`} className={primary} errorClassName="basis-full justify-center text-xs"
              target={isCadFormat(f) ? { conversationId, version, format: f } : null}>
              <Download className="h-4 w-4" strokeWidth={1.8} />{t("Скачать {format}", { format: f.toUpperCase() })}
            </CadDownloadButton>
          ))}
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <button type="button" data-testid="download-buy-login" onClick={() => authStore.openDialog("login")} className={`${secondary} mt-2 w-full`}>
        <LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войдите, чтобы купить скачивание")}
      </button>
    );
  }

  const buy = async () => {
    try {
      const payment = await create({ conversationId, version }).unwrap();
      setState({ kind: "pending", payment });
      if (payment.confirmation_url && provider !== "mock") window.open(payment.confirmation_url, "_blank", "noopener");
    } catch (e) {
      const d = errCode(e);
      const code = typeof d === "object" ? d?.code : d;
      if (code === "already_purchased") setState({ kind: "owned", note: t("Эта версия уже куплена — скачивание бесплатно.") });
      else if (code === "download_included") setState({ kind: "owned", note: t("Скачивание входит в ваш тариф.") });
      else setState({ kind: "error", text: t("Не удалось создать платёж. Попробуйте позже.") });
    }
  };
  const finishMock = async () => {
    if (state.kind !== "pending") return;
    try {
      await complete({ id: state.payment.id, status: "succeeded" }).unwrap();
      setState({ kind: "owned", note: t("Оплата прошла. Версия куплена — скачивание бесплатно.") });
    } catch {
      setState({ kind: "error", text: t("Не удалось провести оплату. Попробуйте позже.") });
    }
  };

  return (
    <div data-testid="download-purchase" className={compact ? "mt-1" : "mt-2"}>
      {state.kind === "pending" ? (
        provider === "mock" ? (
          <>
            <p className="mb-2 rounded-xl bg-warning-soft p-2 text-center text-xs text-ink">{t("Тестовый режим: деньги не списываются.")}</p>
            <button type="button" data-testid="download-buy-finish" onClick={finishMock} disabled={completed.isLoading} className={`${primary} w-full`}>
              {t("Завершить тестовую оплату")}
            </button>
          </>
        ) : (
          <p className="text-center text-xs text-muted">
            {t("Платёж создан, ожидаем подтверждения.")}{" "}
            {state.payment.confirmation_url && (
              <a href={state.payment.confirmation_url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-text hover:underline">{t("Перейти к оплате")}</a>
            )}
          </p>
        )
      ) : (
        <button type="button" data-testid="download-buy" onClick={buy} disabled={created.isLoading} className={`${primary} w-full`}>
          <CreditCard className="h-4 w-4" strokeWidth={1.8} />{t("Купить за {price}", { price: rub(info.price_rub) })}
        </button>
      )}
      {state.kind === "idle" && info.repeat_free !== false && (
        <p className="mt-1 text-center text-xs text-muted">{t("STL и STEP этой версии, повторное скачивание бесплатно")}</p>
      )}
      {state.kind === "error" && <p role="alert" className="mt-1 text-center text-xs text-danger">{state.text}</p>}
    </div>
  );
}
