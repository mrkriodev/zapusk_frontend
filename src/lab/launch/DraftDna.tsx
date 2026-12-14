import { useState } from "react";
import { Dna } from "lucide-react";
import { t } from "../../i18n/i18n";
import { useLazyDownloadDraftDnaQuery } from "../../api/repository/LaunchEstimateApi";
import { saveJson, shortChecksum } from "../dna/dnaUi";

/** C4: ДНК текущего черновика в панели «Спецификация» — короткая сумма и скачивание JSON (GET …/dna/draft?download=1).
 *  Сумма считается как у версии: после запуска без поправок совпадёт с ДНК новой версии. */
export default function DraftDna({ conversationId, checksum, revision }: { conversationId: string; checksum: string; revision: number }) {
  const [download, { isFetching }] = useLazyDownloadDraftDnaQuery();
  const [error, setError] = useState(false);
  const onDownload = async () => {
    setError(false);
    try {
      const file = await download({ conversationId, draftRevision: revision }).unwrap();
      saveJson(file.blob, file.fileName ?? `dna_draft_r${revision}.json`);
    } catch {
      setError(true);
    }
  };
  return (
    <div data-draft-dna={checksum} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <span title={checksum}>{t("ДНК черновика")} <code className="font-mono text-ink-2">{shortChecksum(checksum)}</code></span>
      <button type="button" onClick={() => void onDownload()} disabled={isFetching}
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-accent-text ring-1 ring-line transition-colors hover:bg-panel-2 disabled:opacity-60">
        <Dna aria-hidden className="h-3 w-3" strokeWidth={1.8} />{t("Скачать ДНК (JSON)")}
      </button>
      {error && <span role="alert" className="basis-full text-danger">{t("Не удалось скачать ДНК черновика. Попробуйте ещё раз.")}</span>}
    </div>
  );
}
