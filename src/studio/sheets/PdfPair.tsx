import { useState } from "react";
import { FileText, Link2Off, Loader2 } from "lucide-react";
import { usePairUserFilePdfMutation, useUnpairUserFilePdfMutation } from "../../api/repository/UserFilesApi";
import { t } from "../../i18n/i18n";
import type { PartPassport } from "../../types/apiTypes/UserFilesTypes";

// Пара «.cdw + PDF» (флаг сервера USER_FILES_CDW_PDF_PAIR, контракт zapusk docs/contracts/cdw_pdf_pair.md):
// лист и рамки — из PDF, значения — из .cdw. Сверху листа подпись «Лист из PDF», при нескольких кандидатах — выбор,
// ошибочную пару можно разорвать. Поля pair* приходят только у .cdw и только при включённом флаге — иначе панели нет.

/** Ответ ручки пары: 422 pair_not_candidate, 404 feature_disabled / file_not_found, иначе сообщение сервера */
function pairError(error: unknown): string {
  const e = error as { status?: number; data?: { detail?: { code?: string; message?: string } } };
  const code = e?.data?.detail?.code;
  if (code === "pair_not_candidate") return t("Этот PDF больше не подходит к чертежу: обозначение или число листов не совпадает");
  if (code === "feature_disabled") return t("Пара с PDF на сервере пока не включена");
  if (code === "file_not_found") return t("PDF не найден или нет доступа к его проекту");
  return e?.data?.detail?.message || t("Не удалось сохранить, попробуйте ещё раз");
}

export default function PdfPairBar({ fileId, data, canEdit }: { fileId: string; data: PartPassport; canEdit: boolean }) {
  const [pairPdf, pairState] = usePairUserFilePdfMutation();
  const [unpair, unpairState] = useUnpairUserFilePdfMutation();
  const [error, setError] = useState<string | null>(null);
  const busy = pairState.isLoading || unpairState.isLoading;
  const pair = data.pair ?? null;
  const candidates = data.pair_candidates ?? [];

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(pairError(e));
    }
  };

  if (!pair && !candidates.length && !data.pair_broken) return null;

  return (
    <div data-pdf-pair={pair ? pair.status : data.pair_broken ? "broken" : "choose"} className="space-y-1.5 text-xs">
      {pair ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-panel px-3 py-1.5 text-ink ring-1 ring-line/70">
          <FileText aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />
          <span className="font-medium" data-pdf-pair-label>{t("Лист из PDF")}</span>
          <span className="min-w-0 text-ink-2 [overflow-wrap:anywhere]" data-pdf-pair-name>{pair.pdf_name}</span>
          <span className="text-muted">· {pair.status === "auto" ? t("подобран по обозначению") : t("выбран вручную")}</span>
          {canEdit && (
            <button type="button" data-pdf-unpair disabled={busy} onClick={() => void run(() => unpair(fileId).unwrap())}
              className="ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium text-ink-2 ring-1 ring-line hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
              {unpairState.isLoading ? <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> : <Link2Off aria-hidden="true" className="h-3 w-3" />}
              {t("Это другой чертёж")}
            </button>
          )}
        </p>
      ) : (
        <div className="rounded-xl bg-panel px-3 py-2 ring-1 ring-line/70">
          <p className="text-ink-2" data-pdf-pair-prompt>
            {data.pair_broken
              ? t("Пара с PDF разорвана, показана миниатюра из файла.")
              : t("Нашлось несколько PDF с этим обозначением.")}
            {candidates.length > 0 && " " + (canEdit ? t("Выберите PDF этого чертежа — лист и рамки возьмём из него:") : t("Подходящие PDF:"))}
          </p>
          {candidates.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1" aria-label={t("PDF для листа")}>
              {candidates.map((c) => (
                <li key={c.file_id}>
                  {canEdit ? (
                    <button type="button" data-pdf-candidate={c.file_id} disabled={busy}
                      onClick={() => void run(() => pairPdf({ id: fileId, pdf_file_id: c.file_id }).unwrap())}
                      className="inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-left text-ink ring-1 ring-line hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
                      <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-muted" />
                      <span className="[overflow-wrap:anywhere]">{c.name}</span>
                      {c.sheets != null && <span className="shrink-0 text-muted">· {t("листов: {n}", { n: c.sheets })}</span>}
                    </button>
                  ) : (
                    <span data-pdf-candidate={c.file_id} className="inline-flex items-center gap-1 px-1 py-1 text-ink-2 [overflow-wrap:anywhere]">{c.name}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert" data-pdf-pair-error className="text-danger">{error}</p>}
    </div>
  );
}
