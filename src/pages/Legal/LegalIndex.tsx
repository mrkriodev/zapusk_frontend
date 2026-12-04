import { Link } from "react-router-dom";
import { ChevronRight, FileText } from "lucide-react";
import Layout from "../../components/Layout";
import { brandName, t } from "../../i18n/i18n";
import { LEGAL_DOCS, legalPath } from "../../constants/legal";
import RussianOnlyNote from "./RussianOnlyNote";
import DraftNote from "./DraftNote";

export default function LegalIndex() {
  return (
    // T137: h1 «Документы» стоит сразу под шапкой — в шапке название не повторяем
    <Layout>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-2xl pt-6 sm:pt-10">
          <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[36px]">{t("Документы")}</h1>
          <p className="mt-2 text-[15px] text-muted">{t("Правовые документы платформы {brand}.", { brand: brandName() })}</p>
          <DraftNote many className="mt-4" />
          <RussianOnlyNote className="mt-4" />
          <ul className="mt-6 divide-y divide-line overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
            {LEGAL_DOCS.map((doc) => (
              <li key={doc.slug}>
                <Link to={legalPath(doc.slug)} className="flex items-center gap-3 p-4 transition-colors hover:bg-panel-2 sm:p-5">
                  <FileText className="h-5 w-5 shrink-0 text-accent" strokeWidth={1.7} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-ink">{t(doc.title)}</span>
                    <span className="mt-0.5 block text-sm text-muted">{t(doc.description)}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </Layout>
  );
}
