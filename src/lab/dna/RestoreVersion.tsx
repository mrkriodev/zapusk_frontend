import { useState } from "react";
import { History } from "lucide-react";
import type { CadState } from "../../types/apiTypes/CadTypes";
import { useRestoreCadVersionMutation } from "../../api/repository/LabDnaApi";
import { t } from "../../i18n/i18n";
import { restoreErrorText } from "./dnaUi";

/** C3: «Вернуть эту версию» — новая версия v(max+1), копия vN без перегенерации и без квоты; только автор.
 *  Подтверждение — внутри поповера списка моделей (клик вне поповера его закрывает). */
export default function RestoreVersion({ cad, latest, onRestored }: { cad: CadState; latest: number; onRestored?: (version: number) => void }) {
  const [asking, setAsking] = useState(false);
  const [restore, { isLoading }] = useRestoreCadVersionMutation();
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setError(null);
    try {
      const res = await restore({ conversationId: cad.conversation_id, version: cad.version }).unwrap();
      setAsking(false);
      onRestored?.(res.cad.version);
    } catch (err) {
      setError(restoreErrorText(err));
    }
  };
  const btn = "inline-flex items-center justify-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60";
  if (!asking) return <>
    <button type="button" data-restore={cad.version} onClick={() => { setError(null); setAsking(true); }} className={`${btn} bg-card text-ink ring-1 ring-line hover:bg-panel-2`}>
      <History className="h-3 w-3" aria-hidden />{t("Вернуть эту версию")}
    </button>
    {error && <p role="alert" className="basis-full text-xs text-danger">{error}</p>}
  </>;
  return <div role="group" data-restore-confirm={cad.version} aria-label={t("Вернуть версию {version}?", { version: cad.version })} className="basis-full rounded-lg bg-card p-2.5 text-xs ring-1 ring-line">
    <p className="font-medium text-ink">{t("Вернуть версию {version}?", { version: cad.version })}</p>
    <p className="mt-1 text-muted">{t("Будет создана версия {next} — копия v{version} без перегенерации. Текущие версии останутся в истории.", { next: latest + 1, version: cad.version })}</p>
    {error && <p role="alert" className="mt-1.5 text-danger">{error}</p>}
    <div className="mt-2 flex gap-1.5">
      <button type="button" onClick={() => setAsking(false)} disabled={isLoading} className={`${btn} flex-1 bg-panel-2 text-ink hover:bg-panel-3`}>{t("Отмена")}</button>
      <button type="button" autoFocus onClick={() => void confirm()} disabled={isLoading} className={`${btn} flex-1 bg-accent-strong text-white enabled:hover:bg-accent-strong-hover`}>{isLoading ? t("Возвращаем…") : t("Вернуть")}</button>
    </div>
  </div>;
}
