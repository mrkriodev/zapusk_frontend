import { Navigate, Route, Routes } from "react-router-dom";
import { BillingGate } from "./common";
import Payments from "./Payments";
import PaymentCard from "./Payment";
import Refunds from "./Refunds";
import Grants from "./Grants";
import Subscriptions from "./Subscriptions";

/** Раздел «Платежи» (T179) — отдельный чанк, за флагом billing_enabled. */
export default function BillingRoutes() {
  return (
    <BillingGate>
      <Routes>
        <Route index element={<Payments />} />
        <Route path="payments/:id" element={<PaymentCard />} />
        <Route path="refunds" element={<Refunds />} />
        <Route path="subscriptions" element={<Subscriptions />} />
        <Route path="grants" element={<Grants />} />
        <Route path="*" element={<Navigate to="/billing" replace />} />
      </Routes>
    </BillingGate>
  );
}
