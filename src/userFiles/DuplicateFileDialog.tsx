import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Copy } from "lucide-react";
import { t } from "../i18n/i18n";
import type { DuplicateRef } from "../types/apiTypes/UserFilesTypes";
import type { Upload } from "./uploads";
import { trapTab } from "./focusTrap";
import { formatDate } from "./texts";

/** «Открыть» по умолчанию — «Мои файлы» с раскрытым найденным файлом (та же ссылка, что из уведомлений) */
const knowledgeLink = (ref: DuplicateRef) =>
  `/account/knowledge?project=${encodeURIComponent(ref.project_id)}&file=${encodeURIComponent(ref.id)}`;

/** 409 duplicate_file (project_files.md, §3, USER_FILES_DEDUP): такой файл уже есть в проекте, новый не сохранён.
 *  «Открыть» — найденный файл, «Сохранить копию» — та же загрузка с allow_duplicate=1, «Отмена» — ничего не сохранять. */
export default function DuplicateFileDialog({ upload, onOpen, onCancel }: {
  upload: Upload & { duplicate: DuplicateRef };
  /** Своё «Открыть» (вкладка «Файлы» проекта раскрывает файл на месте); без него — переход в «Мои файлы» */
  onOpen?: (ref: DuplicateRef) => void;
  onCancel: () => void;
}) {
  const navigate = useNavigate();
  const dup = upload.duplicate;
  const boxRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    openRef.current?.focus();
    return () => { if (back?.isConnected) back.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") return trapTab(event, boxRef.current);
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);
  const open = () => {
    onCancel();
    if (onOpen) onOpen(dup);
    else navigate(knowledgeLink(dup));
  };
  const btn = "rounded-full px-4 py-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onCancel} />
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="dup-file-title" aria-describedby="dup-file-text" data-duplicate-dialog
        className="relative w-full max-w-sm rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft"><Copy aria-hidden="true" className="h-5 w-5 text-accent-text" strokeWidth={1.8} /></div>
        <h2 id="dup-file-title" className="mb-2 text-xl font-medium tracking-tight text-ink">{t("Такой файл уже есть")}</h2>
        <p id="dup-file-text" className="text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">
          {t("«{upload}» совпадает с файлом «{name}» в этом проекте (загружен {date}). Новый файл не сохранён.", {
            upload: upload.name, name: dup.name, date: formatDate(dup.created_at),
          })}
        </p>
        {dup.material_differs && (
          <p data-duplicate-material className="mt-3 rounded-2xl bg-warning-soft px-3 py-2 text-sm text-ink">
            {t("У найденного файла другой материал")}{dup.material ? `: ${dup.material}` : ""}.{" "}
            {t("Чтобы считать с материалом {material}, сохраните копию.", { material: dup.material_requested ?? "—" })}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button ref={openRef} type="button" data-duplicate-open onClick={open} className={`${btn} flex-1 bg-accent-strong text-white hover:bg-accent-strong-hover`}>{t("Открыть")}</button>
          <button type="button" data-duplicate-copy onClick={() => upload.saveCopy?.()} className={`${btn} flex-1 bg-panel-2 text-ink hover:bg-panel-3`}>{t("Сохранить копию")}</button>
        </div>
        <button type="button" data-duplicate-cancel onClick={onCancel} className={`${btn} mt-2 w-full py-2 text-muted hover:text-ink`}>{t("Отмена")}</button>
      </div>
    </div>,
    document.body,
  );
}
