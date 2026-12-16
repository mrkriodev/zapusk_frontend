import { Suspense, useState } from "react";
import { lazyChunk } from "../../utils/lazyChunk";
import { Dna, FileBadge } from "lucide-react";
import type { CadState } from "../../types/apiTypes/CadTypes";
import { useLazyDownloadDnaQuery } from "../../api/repository/LabDnaApi";
import { t } from "../../i18n/i18n";
import { saveJson, shortChecksum } from "./dnaUi";

// Паспорт — отдельный чанк: грузится по нажатию
const PassportModal = lazyChunk(() => import("./PassportModal"));

/** C1–C2 на карточке версии: «Паспорт модели», «Скачать ДНК (JSON)» и короткая контрольная сумма ДНК */
export default function DnaBar({ cad, conversationId }: { cad: CadState; conversationId: string }) {
  const [open, setOpen] = useState(false);
  const [download, { isFetching }] = useLazyDownloadDnaQuery();
  const [failed, setFailed] = useState(false);
  const short = shortChecksum(cad.dna_checksum);
  const btn = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-line transition-colors disabled:opacity-60";
  const getDna = async () => {
    setFailed(false);
    try {
      const file = await download({ conversationId, version: cad.version }).unwrap();
      saveJson(file.blob, file.fileName ?? `dna_v${cad.version}.json`);
    } catch {
      setFailed(true);
    }
  };
  return <div data-dna-bar className="mt-3 flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => setOpen(true)} className={`${btn} bg-card text-ink hover:bg-panel-2`}><FileBadge className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{t("Паспорт модели")}</button>
    <button type="button" onClick={() => void getDna()} disabled={isFetching} className={`${btn} bg-card text-ink enabled:hover:bg-panel-2`}><Dna className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{isFetching ? t("Скачивание…") : t("Скачать ДНК (JSON)")}</button>
    {short && <span data-dna-checksum={cad.dna_checksum} title={t("Контрольная сумма ДНК (sha256): {sha}", { sha: cad.dna_checksum ?? "" })}
      className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-2.5 py-1 text-xs text-muted">
      {t("ДНК")} <code className="font-mono text-ink-2">{short}</code>
    </span>}
    {failed && <span role="alert" className="text-xs text-danger">{t("Не удалось скачать ДНК. Попробуйте ещё раз.")}</span>}
    {open && <Suspense fallback={null}><PassportModal cad={cad} conversationId={conversationId} onClose={() => setOpen(false)} /></Suspense>}
  </div>;
}
