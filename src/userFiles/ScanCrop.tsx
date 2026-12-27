import { t } from "../i18n/i18n";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";
import { useSheetUrl } from "./fileBlob";
import type { ScanPlace } from "./scanSources";

/** Вырезка графы со скана рядом с прочитанным значением: сверить, не открывая файл */
export function ScanCrop({ file, place: { sheet, bbox }, label }: { file: UserFile; place: ScanPlace; label: string }) {
  const { url } = useSheetUrl(file, sheet.n);
  if (!url) return null;
  const pad = (bbox[3] - bbox[1]) * 0.15;
  const x = Math.max(0, bbox[0] - pad);
  const y = Math.max(0, bbox[1] - pad);
  const w = Math.min(sheet.width, bbox[2] + pad) - x;
  const h = Math.min(sheet.height, bbox[3] + pad) - y;
  if (w <= 0 || h <= 0) return null;
  const pct = (v: number) => `${v * 100}%`;
  return (
    <span data-scan-crop role="img" aria-label={t("«{label}» на скане", { label })} className="relative mt-1.5 block overflow-hidden rounded-lg bg-white ring-1 ring-line"
      style={{ width: `min(100%, ${Math.round(Math.min(320, (96 * w) / h))}px)`, aspectRatio: `${w} / ${h}` }}>
      <img src={url} alt="" className="absolute max-w-none" style={{ width: pct(sheet.width / w), height: pct(sheet.height / h), left: pct(-x / w), top: pct(-y / h) }} />
    </span>
  );
}
