import { Suspense, useState } from "react";
import { Box, FileImage } from "lucide-react";
import { t, tc } from "../../i18n/i18n";
import type { UserFile } from "../../types/apiTypes/UserFilesTypes";
import StudioSheetMode from "./StudioSheetMode";
import { defaultMode, studioModes, type StudioMode } from "./studioSheetsFlag";
import { lazyChunk } from "../../utils/lazyChunk";

// 3D (three.js) — своим чанком: режим «Лист» его не грузит
const UserFileStudio = lazyChunk(() => import("../../chatFiles/UserFileStudio"));

type Props = { file: UserFile; canEdit: boolean; onClose: () => void; onReread?: () => void; mode?: StudioMode };

/**
 * Файл пользователя в Студии (С1): переключатель «3D | Лист» — только когда доступны оба режима.
 * Чертёж открывается на «Листе», модель — на «3D» (облегчённая сетка, UserFileStudio).
 */
export default function StudioFileWindow({ file, canEdit, onClose, onReread, mode: start }: Props) {
  const modes = studioModes(file);
  const [mode, setMode] = useState<StudioMode>(start && studioModes(file).includes(start) ? start : defaultMode(file));
  const switcher = modes.length > 1 ? <ModeSwitch mode={mode} onMode={setMode} /> : null;
  if (mode === "3d") {
    return (
      <Suspense fallback={null}>
        <UserFileStudio fileId={file.id} title={file.name} onClose={onClose}>
          {switcher && <div className="absolute left-3 top-3 z-30">{switcher}</div>}
        </UserFileStudio>
      </Suspense>
    );
  }
  return <StudioSheetMode file={file} canEdit={canEdit} onClose={onClose} onReread={onReread} switcher={switcher} />;
}

function ModeSwitch({ mode, onMode }: { mode: StudioMode; onMode: (m: StudioMode) => void }) {
  const item = (m: StudioMode, icon: typeof Box, label: string) => {
    const Icon = icon;
    return (
      <button key={m} type="button" role="radio" aria-checked={mode === m} data-studio-mode={m} onClick={() => onMode(m)}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent ${mode === m ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
        <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />{tc("Режим Студии", label)}
      </button>
    );
  };
  return (
    <div role="radiogroup" aria-label={t("Режим Студии")} data-studio-modes className="flex rounded-full bg-panel-2 p-0.5 ring-1 ring-line">
      {item("3d", Box, "3D")}
      {item("sheet", FileImage, "Лист")}
    </div>
  );
}
