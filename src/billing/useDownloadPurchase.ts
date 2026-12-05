import { useGetAccountPlansQuery } from "../api/repository/BillingApi";
import type { DownloadPurchaseInfo } from "../api/repository/PurchaseApi";

export const BILLING_FLAG = import.meta.env.VITE_BILLING_ENABLED === "1";

type Plans = { billing_enabled?: boolean; provider?: string | null; download_purchase?: DownloadPurchaseInfo | null };

/** Покупка доступна: флаг сборки, оплата включена на сервере, сервер отдаёт download_purchase */
export function useDownloadPurchase(): { info: DownloadPurchaseInfo; provider: string | null } | null {
  const { data } = useGetAccountPlansQuery(undefined, { skip: !BILLING_FLAG });
  const p = data as Plans | undefined;
  if (!BILLING_FLAG || !p?.billing_enabled || !p.download_purchase) return null;
  return { info: p.download_purchase, provider: p.provider ?? null };
}

