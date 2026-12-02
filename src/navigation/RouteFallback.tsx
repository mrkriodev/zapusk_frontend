import { Loader2 } from "lucide-react";
import Layout from "../components/Layout";
import { t } from "../i18n/i18n";

/** Общий fallback для страниц, загружаемых по требованию (React.lazy): оболочка с меню и индикатор загрузки. */
export default function RouteFallback() {
  return (
    <Layout>
      <div role="status" aria-busy="true" className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        {t("Загрузка…")}
      </div>
    </Layout>
  );
}
