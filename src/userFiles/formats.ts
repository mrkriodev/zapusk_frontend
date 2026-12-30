// T146: какие файлы читаем, какие форматы закрыты и как из них сохранить STEP и PDF.

/** Включён ли экран «Мои файлы» и метки источника в ответах (сборка с VITE_USER_FILES_ENABLED=1) */
export const USER_FILES_ENABLED = import.meta.env.VITE_USER_FILES_ENABLED === "1";

/** Лимит одного файла по плану P0, если сервер не прислал свой */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Читатели P0 (контракт T146-A): DOCX и PDF, XLSX/CSV, STEP/STL/3MF/OBJ — принимаются всегда */
export const BASE_ACCEPTED = [".pdf", ".docx", ".xlsx", ".csv", ".step", ".stp", ".stl", ".3mf", ".obj"] as const;

/** T177: чертежи КОМПАС (CDW, SPW), фрагменты КОМПАС (FRW), DXF и DWG — принимаются, только если сервер включил формат
 *  (GET /user-files/formats → items[].enabled). Пока ответа нет или формат выключен — как раньше: подсказка про PDF/STEP.
 *  FRW при выключенном флаге сервер в items вообще не присылает — тогда он остаётся закрытым форматом (CLOSED). */
export const OPTIONAL_DRAWINGS = [".cdw", ".spw", ".frw", ".dxf", ".dwg"] as const;

/** IGES: сервер читает геометрию, как у STEP. Включается сервером; выключен — «Формат не читается» */
export const IGES_MODELS = [".igs", ".iges"] as const;
export const isIges = (ext: string) => (IGES_MODELS as readonly string[]).includes(ext.toLowerCase());

/** 3D-модели КОМПАС: читаются только свойства, состав и картинка, без геометрии. Включаются сервером так же, как .frw;
 *  пока формата нет в ответе — остаётся подсказка про STEP (CLOSED). */
export const KOMPAS_MODELS = [".m3d", ".a3d"] as const;

/** Родные файлы NX, SolidWorks, T-FLEX и Inventor: читаются свойства и картинка (если она есть в файле), без геометрии и размеров.
 *  Включаются сервером по одному; пока формата нет в ответе — подсказка про STEP и PDF (CLOSED). */
export const CAD_FILES = [".prt", ".sldprt", ".sldasm", ".slddrw", ".grb", ".ipt", ".iam"] as const;

/** Parasolid: читается только заголовок файла (программа, версия ядра, дата), модель — нет. Включается сервером; выключен — «Формат не читается» */
export const PARASOLID_FILES = [".x_t", ".x_b"] as const;

/** Расчётные файлы Abaqus (.inp), Nastran (.bdf, .dat) и VTK (.vtu): сводка по модели и таблицы, без геометрии и переноса в расчёт.
 *  Включаются сервером; выключены — «Формат не читается» */
export const CAE_FILES = [".inp", ".bdf", ".dat", ".vtu"] as const;

/** Сканы и фото чертежей: со страницы распознаётся основная надпись. Читаются, только если у формата в ответе сервера scan: true;
 *  без него JPG и PNG — вложения без чтения (файлы проекта и задач), а TIFF не принимается */
export const SCAN_IMAGES = [".jpg", ".jpeg", ".png", ".tif", ".tiff"] as const;
export const SCAN_MIME = ["image/jpeg", "image/png", "image/tiff"];
export const isScanImage = (ext: string) => (SCAN_IMAGES as readonly string[]).includes(ext.toLowerCase());
export const isTiff = (ext: string) => ext === ".tif" || ext === ".tiff";

/** Что сервер сейчас читает: включённые форматы, а картинки — только с признаком scan (иначе они лишь хранятся) */
export const readableExts = (items: readonly { ext: string; enabled: boolean; scan?: boolean }[]) =>
  new Set(items.filter((f) => f.enabled && f.ext && (f.scan === true || !isScanImage(f.ext))).map((f) => f.ext.toLowerCase()));

/** Форматы, у которых есть только карточка свойств: числовых значений для подтверждения и переноса нет */
export const isPropertiesOnly = (ext: string) => ([...KOMPAS_MODELS, ...CAD_FILES, ...PARASOLID_FILES, ...CAE_FILES] as readonly string[]).includes(ext.toLowerCase());

/** Что взято из родного файла САПР: карточка без размеров и текста. null — обычный файл, у него счётчики и общий статус.
 *  Чертёж NX сервер отдаёт как kind «drawing»: есть лист, чисел нет */
export function cadCard(file: { ext: string; kind: string | null; status: string; has_preview_mesh?: boolean; has_thumbnail?: boolean }): { label: string; note: string } | null {
  const ext = file.ext.toLowerCase();
  if (file.status !== "partial" || !([...KOMPAS_MODELS, ...CAD_FILES] as readonly string[]).includes(ext)) return null;
  if (file.kind === "drawing") return { label: "Прочитан лист", note: "размеры с листа не извлекаются" };
  if (file.has_preview_mesh) return { label: "Прочитана карточка", note: ext === ".prt" || ext === ".sldprt" ? "свойства и 3D-модель" : "свойства и приближённая 3D-сетка" };
  return { label: "Прочитана карточка", note: file.has_thumbnail ? "свойства и картинка, без геометрии" : "только свойства, без геометрии" };
}

export const OPTIONAL_ACCEPTED = [...OPTIONAL_DRAWINGS, ...IGES_MODELS, ...KOMPAS_MODELS, ...CAD_FILES, ...PARASOLID_FILES, ...CAE_FILES, ...SCAN_IMAGES] as const;

export const ACCEPTED = [...BASE_ACCEPTED, ...OPTIONAL_ACCEPTED] as const;

export type CadSystem = "kompas" | "tflex" | "solidworks" | "nx" | "inventor" | "nanocad" | "catia";

/** Закрытые форматы САПР: сайт их сейчас не читает, просим сохранить в STEP (модель) и PDF (чертёж).
 *  .frw, .m3d, .a3d и CAD_FILES — закрытые, пока сервер не включил их чтение (тогда он в списке принятых и подсказки нет) */
const CLOSED: Record<string, CadSystem> = {
  ".m3d": "kompas", ".a3d": "kompas", ".frw": "kompas",
  ".grb": "tflex", ".grs": "tflex",
  ".sldprt": "solidworks", ".sldasm": "solidworks", ".slddrw": "solidworks",
  ".prt": "nx",
  ".ipt": "inventor", ".iam": "inventor", ".idw": "inventor",
  ".catpart": "catia", ".catproduct": "catia", ".catdrawing": "catia",
};

/** Выключенный на сервере формат из OPTIONAL_ACCEPTED: подсказка той САПР, как до T177 (у DXF подсказки не было) */
const HINT_WHEN_OFF: Record<string, CadSystem> = { ".cdw": "kompas", ".spw": "kompas", ".dwg": "nanocad" };

/** Расширения закрытых форматов: в выборе файла, чтобы показать подсказку про STEP и PDF */
export const CLOSED_EXTENSIONS = Object.keys(CLOSED);

const isOptional = (ext: string) => (OPTIONAL_ACCEPTED as readonly string[]).includes(ext);

/** Что принимаем сейчас: базовые форматы и включённые сервером из OPTIONAL_ACCEPTED */
export const acceptedNow = (enabled: ReadonlySet<string>): string[] => [...BASE_ACCEPTED, ...OPTIONAL_ACCEPTED.filter((ext) => enabled.has(ext))];

/** Чертёжные расширения: для них важнее PDF, для моделей — STEP */
const DRAWINGS = new Set([".cdw", ".frw", ".spw", ".grs", ".slddrw", ".idw", ".dwg", ".catdrawing"]);

export const CAD_SYSTEMS: CadSystem[] = ["kompas", "tflex", "solidworks", "nx", "inventor", "nanocad", "catia"];

/** Название САПР (имена собственные; КОМПАС-3D переводится как KOMPAS-3D — ключ словаря) */
export const CAD_NAME: Record<CadSystem, string> = {
  kompas: "КОМПАС-3D", tflex: "T-FLEX CAD", solidworks: "SolidWorks", nx: "Siemens NX", inventor: "Autodesk Inventor",
  nanocad: "nanoCAD", catia: "CATIA",
};

/** Пути в меню: модель → STEP, чертёж → PDF. Строки — ключи перевода (en/zh в словаре userFiles) */
export const CAD_STEPS: Record<CadSystem, { step: string; pdf: string }> = {
  kompas: { step: "Файл → Сохранить как… → тип файла STEP AP214 (*.stp)", pdf: "Файл → Сохранить как… → тип файла PDF" },
  tflex: { step: "Файл → Экспорт → STEP", pdf: "Файл → Экспорт → PDF" },
  solidworks: { step: "Файл → Сохранить как… → STEP AP214 (*.step)", pdf: "Файл → Сохранить как… → Adobe PDF (*.pdf)" },
  nx: { step: "Файл → Экспорт → STEP", pdf: "Файл → Экспорт → PDF" },
  inventor: { step: "Файл → Экспорт → Формат САПР → STEP (*.stp)", pdf: "Файл → Экспорт → Экспорт в PDF" },
  nanocad: { step: "Файл → Экспорт → STEP", pdf: "Файл → Печать → принтер PDF" },
  catia: { step: "Файл → Сохранить как… → тип stp", pdf: "Файл → Сохранить как… → тип pdf" },
};

export const extOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
};

export type FileCheck =
  | { ok: true }
  | { ok: false; reason: "closed"; cad: CadSystem; drawing: boolean; ext: string }
  | { ok: false; reason: "unsupported"; ext: string }
  | { ok: false; reason: "too_big"; limit: number }
  | { ok: false; reason: "empty" };

/** Проверка до загрузки; сервер всё равно проверяет расширение, сигнатуру и лимиты сам */
/** accepted — список расширений из GET /user-files/formats (enabled), если проверка идёт по серверу: тогда новые
 *  форматы сервера принимаются без правки фронта. Без него — базовые и включённые сервером из OPTIONAL_ACCEPTED. */
export function checkFile(file: { name: string; size: number }, limit = MAX_FILE_BYTES, enabled: ReadonlySet<string> = new Set(), accepted?: readonly string[] | null): FileCheck {
  const ext = extOf(file.name);
  const list = accepted ?? acceptedNow(enabled);
  const cad = list.includes(ext) ? undefined : CLOSED[ext] ?? (isOptional(ext) && !enabled.has(ext) ? HINT_WHEN_OFF[ext] : undefined);
  if (cad) return { ok: false, reason: "closed", cad, drawing: DRAWINGS.has(ext), ext };
  if (!list.includes(ext)) return { ok: false, reason: "unsupported", ext };
  if (file.size === 0) return { ok: false, reason: "empty" };
  if (file.size > limit) return { ok: false, reason: "too_big", limit };
  return { ok: true };
}
