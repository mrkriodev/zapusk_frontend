import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { Paperclip } from "lucide-react";
import { requireAuth } from "../auth/guard";
import { t } from "../i18n/i18n";
import { formatSize } from "../userFiles/texts";
import { MAX_FILE_BYTES } from "../userFiles/formats";

type AttachButtonProps = {
  /** Расширения для системного окна выбора (.pdf,.docx,…) */
  accept?: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  /** Куда вернуть гостя после входа */
  path?: string;
  className?: string;
  /** Подпись рядом со скрепкой (пустой экран Лаборатории) */
  label?: string;
  /** Предел файла от сервера (useChatUploads().limit); без него — запасной */
  limit?: number;
};

const BASE = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent";

/** Скрепка в строке ввода (T184): гостю — окно входа, в аккаунте — системный выбор файлов */
export default function AttachButton({ accept, onFiles, disabled, path, className, label, limit }: AttachButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" data-attach aria-label={label ? undefined : t("Приложить файл")}
        title={t("Приложить файл: PDF, DOCX, XLSX, STEP, STL… до {size}", { size: formatSize(limit ?? MAX_FILE_BYTES) })} disabled={disabled}
        onClick={() => { if (requireAuth("chat_attach", null, path)) input.current?.click(); }}
        className={className ?? BASE}>
        <Paperclip aria-hidden="true" className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
        {label && <span>{label}</span>}
      </button>
      <input ref={input} data-attach-input type="file" multiple hidden accept={accept} tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) onFiles(files);
        }} />
    </>
  );
}

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

/** Зона перетаскивания вокруг чата: подсветка и подпись поверх, ввод при этом не блокируется */
export function DropZone({ onFiles, disabled, className, children, path }: {
  onFiles: (files: File[]) => void; disabled?: boolean; className?: string; children: ReactNode; path?: string;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  if (disabled) return <div className={className}>{children}</div>;
  return (
    <div data-chat-dropzone data-drag-over={over || undefined} className={`relative ${className ?? ""}`}
      onDragEnter={(event) => { if (!hasFiles(event)) return; event.preventDefault(); depth.current += 1; setOver(true); }}
      onDragOver={(event) => { if (!hasFiles(event)) return; event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "copy"; setOver(true); }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length && requireAuth("chat_attach", null, path)) onFiles(files);
      }}>
      {children}
      {over && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-card/85 px-4 text-center text-sm font-medium text-ink">
          {t("Отпустите, чтобы приложить файл")}
        </div>
      )}
    </div>
  );
}
