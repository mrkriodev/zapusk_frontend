import { AlertTriangle, Info } from "lucide-react";
import type { DocError, EngineeringDocument } from "../types/apiTypes/UserFilesTypes";
import { caeNote } from "./caeLabels";
import { parasolidRemark } from "./parasolidLabels";
import { refText } from "./refText";
import { scanRemark } from "./scanTexts";
import { errorText, noteText, splitDocErrors } from "./texts";

/** Что прочитано из родного файла САПР: только свойства или ещё и приближённая сетка (T-FLEX) */
const GEOMETRY_CODES = ["geometry_not_read", "mesh_only", "geometry_restored"];

const withRef = (text: string, err: DocError) => (err.ref && refText(err.ref) ? `${text} · ${refText(err.ref)}` : text);

/** Замечания читателя в карточке «Как я понял»: предупреждения оранжевым, информационные — серым примечанием. */
export function DocRemarks({ doc, limit }: { doc: Pick<EngineeringDocument, "status" | "errors" | "model3d" | "geometry"> & { kind?: string }; limit?: number }) {
  // Родной файл САПР: про геометрию говорим всегда, даже если сервер не продублировал код в errors
  const errors = doc.model3d && doc.status !== "error" && !doc.errors.some((e) => GEOMETRY_CODES.includes(e.code))
    ? [{ code: doc.geometry ? "mesh_only" : "geometry_not_read", message: "" }, ...doc.errors] : doc.errors;
  const { warnings, notes } = splitDocErrors({ status: doc.model3d && doc.status !== "error" ? "partial" : doc.status, errors });
  // Расчётный файл: сервер пишет точнее, что именно не вошло (лимит, файл INCLUDE, неизвестные карты)
  const warnText = (err: DocError) => (doc.kind === "mesh" && (caeNote(err.code, err.message) ?? err.message)) || errorText(err.code, err.message);
  const cut = <T,>(list: T[]) => (limit ? list.slice(0, limit) : list);
  return (
    <>
      {warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-[13px] text-warning" data-doc-warnings>
          {cut(warnings).map((err, i) => (
            <li key={i} className="flex items-start gap-1.5" data-doc-warning={err.code}>
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0">{withRef(parasolidRemark(doc.model3d, err) ?? scanRemark(err.code, err.message) ?? warnText(err), err)}</span>
            </li>
          ))}
        </ul>
      )}
      {notes.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-muted" data-doc-notes>
          {cut(notes).map((err, i) => (
            <li key={i} className="flex items-start gap-1.5" data-doc-note={err.code}>
              <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0">{withRef(scanRemark(err.code, err.message) ?? (doc.kind === "mesh" ? caeNote(err.code, err.message) : null) ?? noteText(err.code, err.message), err)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
