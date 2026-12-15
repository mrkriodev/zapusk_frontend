import { Navigate, Route, Routes } from "react-router-dom";
import Ledger from "./Ledger";
import Grant from "./Grant";
import Reconcile from "./Reconcile";

/** Раздел «Кредиты» (ТЗ 9.2.6, credits_ledger.md 5.1–5.3): журнал всех счетов, начисление с 2FA, сверка. finance и superadmin. */
export default function CreditsRoutes() {
  return (
    <Routes>
      <Route index element={<Ledger />} />
      <Route path="grant" element={<Grant />} />
      <Route path="reconcile" element={<Reconcile />} />
      <Route path="*" element={<Navigate to="/credits" replace />} />
    </Routes>
  );
}
