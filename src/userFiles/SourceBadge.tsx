import { FileText, Library } from "lucide-react";
import { t } from "../i18n/i18n";
import type { DocRef } from "../types/apiTypes/UserFilesTypes";
import { USER_FILES_ENABLED } from "./formats";
import { refText } from "./refText";

/** Поля источника ответа RAG/Лаборатории для метки (T146-E: поиск по общему и личному ядру) */
export type SourceOrigin = {
  /** user_file — файл пользователя (user_kb), core — общее ядро ZAPUSK; нет поля — общее ядро */
  origin?: "user_file" | "core" | null;
  file_name?: string | null;
  page?: number | null;
  ref?: DocRef | null;
};

/** Метка источника: «ваш файл: записка.docx, с. 4» — всегда, если сервер прислал origin=user_file
 *  (флаги фронта и сервера могут разойтись); «ядро ZAPUSK» — только с флагом VITE_USER_FILES_ENABLED. */
export default function SourceBadge({ source }: { source: SourceOrigin }) {
  if (source.origin === "user_file") {
    const where = refText(source.ref ?? (source.page != null ? { page: source.page } : null));
    const label = where
      ? t("ваш файл: {name}, {where}", { name: source.file_name ?? "", where })
      : t("ваш файл: {name}", { name: source.file_name ?? "" });
    return (
      <span data-source-origin="user_file" className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 align-middle text-[11px] font-medium text-accent-text">
        <FileText aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
    );
  }
  if (!USER_FILES_ENABLED) return null;
  return (
    <span data-source-origin="core" className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2 py-0.5 align-middle text-[11px] font-medium text-muted ring-1 ring-line">
      <Library aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={2} />
      {t("ядро ZAPUSK")}
    </span>
  );
}
