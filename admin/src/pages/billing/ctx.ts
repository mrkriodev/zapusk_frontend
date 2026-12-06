import { createContext, useContext } from "react";
import type { BillingCan, BillingStatus } from "../../billing";

export type BillingContext = { status: BillingStatus; can: BillingCan; me: { email: string } | null };
export const BillingCtx = createContext<BillingContext | null>(null);

/** Статус раздела и права текущего сотрудника — внутри BillingGate */
export function useBilling() {
  const c = useContext(BillingCtx);
  if (!c) throw new Error("useBilling вне BillingGate");
  return c;
}
