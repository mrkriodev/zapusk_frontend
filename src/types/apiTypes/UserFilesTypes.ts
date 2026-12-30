// T146: пользовательские инженерные файлы и личное ядро знаний.
// Контракт T146-A (mrkriodev/zapusk, ветка feature/user-files): api/openapi.yaml, тег user-files;
// модель документа zapusk.doc/1 — api/user_files_doc.py.

/** Статус чтения: queued → reading → ready | partial | error */
export type UserFileStatus = "queued" | "reading" | "ready" | "partial" | "error";

/** image и text — вложения без чтения (JPG, PNG, TXT; project_files.md, §5) */
export type DocKind = "model3d" | "drawing" | "note" | "table" | "fields" | "image" | "text" | "mesh";

export interface UserFile {
  id: string;
  project_id: string;
  name: string;
  ext: string;
  size: number;
  sha256?: string;
  status: UserFileStatus;
  error_code: string | null;
  kind: DocKind | null;
  reader?: { name: string; version: string } | null;
  values_total: number;
  /** Значения с confidence < 0,8 — ждут ручного подтверждения */
  values_confirm: number;
  values_confirmed: number;
  /** Фрагментов (text_chunks) в личном ядре user_kb; null — чтение или индексация не закончены */
  chunks?: number | null;
  uploaded_by?: string;
  created_at: string;
  read_at?: string | null;
  /** С1: у файла построена сетка просмотра (GET /user-files/{id}/preview-mesh) — открывается «3D» в Студии */
  has_preview_mesh?: boolean;
  /** Лист 1 построен сервером (GET /user-files/{id}/sheets/1); поля нет — сервер прежней версии */
  has_sheet?: boolean;
  /** T184: ход чтения с оценкой процента (≤ 95 до конца, 100 — прочитан) */
  progress?: ReadProgress | null;
  /** Файлы проекта и задач (project_files.md v1): вложение без чтения (JPG, PNG, TXT) — без «Как я понял» */
  stored_only?: boolean;
  /** Права из ответа сервера; старый сервер полей не присылает — тогда фронт решает по роли */
  can_delete?: boolean;
  download_url?: string | null;
  view_url?: string | null;
  /** Есть картинка из самого файла (КОМПАС): GET /user-files/{id}/thumbnail, PNG с авторизацией */
  has_thumbnail?: boolean;
  /** В каких задачах файл (только в списке проекта и при features.task_files) */
  tasks?: FileTaskRef[];
}

export type FileTaskRef = { id: string; number: number; title: string };

/** Дубль файла (project_files.md, §3, USER_FILES_DEDUP): найденный файл того же проекта с тем же содержимым и расширением.
 *  material_differs — в загрузке был передан другой материал (он в material_requested), у найденного он не меняется. */
export type DuplicateRef = {
  id: string; name: string; created_at: string; project_id: string;
  material?: string | null; material_differs?: boolean; material_requested?: string | null;
};

/** 409 file_in_use при удалении: файл прикреплён другими участниками; can_force — только у владельца проекта */
export type FileInUse = {
  message?: string;
  links?: { tasks?: number; dialogs?: number };
  tasks?: FileTaskRef[];
  can_force?: boolean;
};

/** Файл в задаче (project_files.md, §2): прикрепил, когда и можно ли открепить — права из ответа */
export interface TaskFile extends UserFile {
  attached_by: { id: string; handle: string; name: string | null } | null;
  attached_at: string;
  can_detach: boolean;
}

export interface TaskFileList {
  items: TaskFile[];
  can_upload: boolean;
  can_attach: boolean;
}

/** T184: {stage, percent, eta_s, overdue} — оценка по размеру и формату, не по страницам */
export interface ReadProgress {
  stage: UserFileStatus;
  percent: number;
  eta_s: number;
  /** Читается дольше оценки — «Ещё читаю…» на 95 % */
  overdue: boolean;
}

/** T184: связь файла с сообщением диалога (POST /user-files с conversation_id, POST /user-files/{id}/attach) */
export interface ChatAttachmentLink {
  conversation_id: string;
  message_id: string | null;
}

/** 200 с duplicate_of (загрузка в задачу или диалог при USER_FILES_DEDUP): прикреплён найденный файл, чтение не запускалось */
export type ChatUploadResult = UserFile & { attachment?: ChatAttachmentLink | null; created?: boolean; duplicate_of?: DuplicateRef | null };

/** T184: GET /conversations/{id}/attachments */
export interface ConversationAttachment {
  file: UserFile;
  message_id: string | null;
  attached_at: string;
  progress: ReadProgress;
  summary: { kind: DocKind | null; values_total: number; values_confirm: number; error_code: string | null };
}

export interface ConversationAttachmentList {
  conversation_id: string;
  items: ConversationAttachment[];
}

export interface UserFileList {
  items: UserFile[];
  /** project_files.md v1: можно ли загружать в проект (нет поля — старый сервер) */
  can_upload?: boolean;
  features?: { task_files?: boolean; download?: boolean; stored_formats?: boolean; dedup?: boolean };
}

/** T177: GET /user-files/formats — какие форматы сервер читает сейчас */
export interface UserFileFormat {
  ext: string;
  enabled: boolean;
  /** Вложение без чтения (JPG, PNG, TXT): хранится и скачивается, но не читается */
  stored_only?: boolean;
  /** Картинка читается как скан чертежа (JPG, PNG, TIFF) */
  scan?: boolean;
  /** Читаемую картинку можно сохранить и вложением (as_attachment=1); нет признака — нельзя */
  attachment_allowed?: boolean;
  /** Предел для цветных картинок; для чёрно-белых и серых — max_pixels_bw */
  max_pixels?: number | null;
  max_pixels_bw?: number | null;
  max_pages?: number | null;
  /** Сколько страниц принимается и сколько первых распознаётся */
  accept_max_pages?: number | null;
  ocr_max_pages?: number | null;
  kind?: string | null;
  max_bytes?: number | null;
  /** Только при enabled:false — тот же текст, что POST /user-files отдаёт при отказе */
  reason?: string | null;
}

export interface UserFileFormats {
  items: UserFileFormat[];
  enabled?: string[];
  max_bytes?: number | null;
}

/** T146: owner | editor | viewer. С P1 (projects_p1.md) проект один: editor → engineer, добавились architect и auditor.
 *  editor оставлен для старого сервера. */
export type ProjectRole = "owner" | "architect" | "engineer" | "editor" | "viewer" | "auditor";

export interface Project {
  id: string;
  title: string;
  role: ProjectRole;
  /** P1: то же, что role */
  my_role?: ProjectRole;
  owner_id?: string;
  files_count?: number;
  created_at?: string;
}

export interface ProjectList {
  items: Project[];
}

/** Ошибка API T146: {detail: {code, message}} */
export type UserFilesErrorCode =
  | "feature_disabled" | "file_too_large" | "quota_exceeded" | "invalid_extension"
  | "signature_mismatch" | "macro_not_allowed" | "not_ready" | "forbidden";

// ---- zapusk.doc/1 ----

/** Место в файле. page с 1; paragraph и table с 0; face — индекс или "all"; bbox — pt (PDF) или мм (геометрия) */
export interface DocRef {
  page?: number | null;
  sheet?: string | null;
  cell?: string | null;
  range?: string | null;
  paragraph?: number | null;
  table?: number | null;
  block?: string | null;
  face?: number | "all" | null;
  bbox?: number[] | null;
  /** ocr — распознано со скана */
  origin?: "ocr" | null;
}

/** Поля, которые сервер добавляет каждому значению в GET /document */
interface ServerValue {
  /** «params/3», «dimensions/0», «title_block/mass_kg», «geometry/volume_mm3» */
  value_id?: string;
  /** confidence < 0,8 */
  needs_confirm?: boolean;
  /** T194 (zapusk #176): main — основная карточка «Как я понял», folded — под строкой «ещё N значений — проверьте».
   *  Нет поля — старый сервер: все значения основные. */
  card?: "main" | "folded";
}

export interface DocError {
  code: string;
  message: string;
  ref?: DocRef | null;
}

export interface DocParam extends ServerValue {
  /** Ключ словаря Лаборатории (thrust_N, Pc_MPa, fuel, oxidizer, OF_ratio…) или null */
  key: string | null;
  label_raw: string;
  /** Вид допуска формы или расположения (Flatness, Position…); null — не определён, нет поля — старый ответ */
  tolerance_kind?: string | null;
  value: number | string | boolean;
  /** Исходный текст файла, если value приведено к значению Лаборатории («O2 жидкий» при value LOX), zapusk #100 */
  value_raw?: string | null;
  unit: string | null;
  /** В базовых СИ (Н, Па, К, кг, м) */
  si_value?: number | null;
  ref: DocRef;
  confidence: number;
}

export interface DocDimension extends ServerValue {
  value: number;
  unit: string;
  tol_plus?: number | null;
  tol_minus?: number | null;
  fit?: string | null;
  /** Знак размера: ⌀, R, M (S⌀, SR — STEP PMI); у части читателей может не быть */
  prefix?: string | null;
  ref: DocRef;
  confidence: number;
}

export interface GeomValue extends ServerValue {
  value: number;
  unit: string;
  ref: DocRef;
  confidence: number;
}

export interface DocGeometry {
  bbox_mm: [number, number, number] | number[];
  volume_mm3?: number | null;
  area_mm2?: number | null;
  watertight?: boolean | null;
  min_wall_mm?: number | null;
  overhang_area_mm2?: number | null;
  units_guess?: "mm" | "cm" | "m" | "inch" | "unknown";
  mass_kg?: number | null;
  density_kg_m3?: number | null;
  material_code?: string | null;
  bodies?: number | null;
  triangles?: number | null;
  build_axis?: "X" | "Y" | "Z";
  overhang_angle_deg?: number;
  checks?: Record<string, Record<string, unknown>>;
  values?: Record<string, GeomValue>;
}

export interface DocTitleBlock extends ServerValue {
  designation?: string | null;
  name?: string | null;
  material?: string | null;
  mass_kg?: number | null;
  scale?: string | null;
  sheet?: string | null;
  ref: DocRef;
  confidence: number;
  /** Место и уверенность каждой графы (сейчас — только со скана) */
  cells?: Partial<Record<"designation" | "name" | "material" | "mass_kg" | "scale" | "sheet", { ref: DocRef; confidence: number }>> | null;
}

export interface DocTable {
  title?: string | null;
  header: string[];
  rows: (number | string | null)[][];
  units?: (string | null)[];
  ref: DocRef;
  kind?: "materials" | "params" | "timeseries" | "other";
}

export interface Model3dPart {
  designation: string | null;
  name: string | null;
  quantity: number | null;
  mass_kg: number | null;
}

/** Свойства файла САПР (.m3d, .a3d, .prt, .sldprt, .sldasm, .slddrw, .grb, .ipt, .iam): геометрия не читается */
/** Откуда модель: заголовок файла Parasolid. У остальных форматов source — null */
export interface Model3dSource {
  format: "parasolid";
  encoding: "text" | "neutral_binary" | "bare_binary" | null;
  application: string | null;
  kernel_version: string | null;
  schema_name: string | null;
  /** YYYY-MM-DD; null — дату не разобрали, тогда она как в файле лежит в date_raw */
  date: string | null;
  date_raw: string | null;
  units: "m" | null;
}

export interface DocModel3d {
  designation: string | null;
  name: string | null;
  mass_kg: number | null;
  material: string | null;
  /** null — из файла не узнать (чертёж, T-FLEX) */
  is_assembly: boolean | null;
  composition: Model3dPart[];
  /** Состав длиннее, чем отдал сервер */
  composition_truncated?: boolean;
  source?: Model3dSource | null;
  /** Коды подсказок («send_step_for_3d»), не ошибки */
  hints?: string[];
}

export interface EngineeringDocument {
  schema: "zapusk.doc/1";
  file_id: string;
  kind: DocKind;
  reader: { name: string; version: string };
  status: "ok" | "partial" | "error";
  errors: DocError[];
  /** T194: число основных и свёрнутых карточек (только в ответе GET /document) */
  cards?: { main: number; folded: number };
  geometry?: DocGeometry | null;
  model3d?: DocModel3d | null;
  title_block?: DocTitleBlock | null;
  dimensions: DocDimension[];
  params: DocParam[];
  tables: DocTable[];
  formulas: { latex: string; ref: DocRef }[];
  text_chunks: { text: string; ref: DocRef }[];
}

export interface ConfirmedValue {
  value_id: string;
  key: string | null;
  label_raw?: string | null;
  value: unknown;
  unit: string | null;
  si_value?: number | null;
  ref: DocRef;
  confidence: number;
  source: "read" | "corrected";
  confirmed_by?: string;
  confirmed_at?: string;
}

export interface ConfirmedValueList {
  items: ConfirmedValue[];
}

export interface ConfirmValuesRequest {
  values: { value_id: string; value?: unknown; unit?: string | null; key?: string | null; remove?: boolean }[];
}

export interface LabTransfer {
  conversation_id: string;
  applied: string[];
  skipped: { value_id: string; reason: string; message?: string }[];
  draft?: unknown;
  draft_revision?: number;
}

// ── D2 (T95): технический паспорт детали поверх чертежа (zapusk.part_passport/1) ──

export type PassportStatus = "extracted" | "confirmed" | "corrected";
export type PassportGroup = "identification" | "material" | "mass" | "geometry" | "dimensions" | "roughness" | "params";

/** Источник значения: место в файле; bbox — рамка на листе sheet_n (начало — левый верхний угол, ось y вниз) */
export interface PassportSource extends DocRef {
  file_id: string;
  sheet_n?: number | null;
  /** Пара .cdw+PDF: рамка стоит на листе PDF */
  sheet_source?: "pdf" | null;
}

export interface PassportItem {
  /** Тот же value_id, что у POST /user-files/{id}/values */
  value_id: string;
  label?: string | null;
  /** Поле основной надписи или геометрии: designation, name, material, mass_kg, scale, sheet, bbox_x… */
  field?: string | null;
  key?: string | null;
  /** С учётом исправления пользователя */
  value: number | string | boolean | null;
  unit: string | null;
  value_raw?: string | null;
  extracted: { value: number | string | boolean | null; unit: string | null };
  /** Размер как на чертеже: «⌀50 H7», «30 +0,1 -0,2» */
  shown?: string | null;
  tol_plus?: number | null;
  tol_minus?: number | null;
  fit?: string | null;
  prefix?: string | null;
  status: PassportStatus;
  confidence: number | null;
  needs_confirm: boolean;
  method: string;
  source: PassportSource;
  confirmed_by: string | null;
  confirmed_at: string | null;
  /** Пара .cdw+PDF: прежний источник в .cdw, когда рамка взята из PDF */
  source_cdw?: PassportSource | null;
  /** Пара .cdw+PDF: в PDF значение записано иначе — «проверьте»; value не подменяется */
  pdf_mismatch?: { pdf_text: string } | null;
}

/** Пара «.cdw + PDF» (флаг сервера USER_FILES_CDW_PDF_PAIR): лист из PDF, значения из .cdw */
export interface CdwPdfPair {
  pdf_file_id: string;
  pdf_name: string;
  status: "auto" | "chosen";
  sheets_from: "pdf";
  label: string;
}

export interface CdwPdfCandidate {
  file_id: string;
  name: string;
  designation: string | null;
  sheets: number | null;
}

export interface CdwPdfPairState {
  pair: CdwPdfPair | null;
  pair_candidates: CdwPdfCandidate[];
  pair_broken: boolean;
  can_download?: boolean;
}

export interface PassportSheet {
  n: number;
  kind: "svg" | "png";
  width: number;
  height: number;
  unit: "mm" | "pt" | "unit";
  page?: number;
  layout?: string;
  /** Лист показан не полностью (сейчас — лист КОМПАС): часть объектов чертежа на картинку не попала */
  partial?: boolean;
  /** Сколько объектов не показано; 0 или нет поля — число неизвестно */
  not_shown?: number;
}

export interface PartPassport {
  schema: "zapusk.part_passport/1";
  file_id: string;
  part: { designation: string | null; name: string | null };
  version: { sha256: string; read_at: string | null; reader: string; source_format: string };
  kind: DocKind | null;
  status: string;
  only_confirmed: boolean;
  counts: { total: number; extracted: number; confirmed: number; corrected: number; needs_confirm: number };
  groups: Record<PassportGroup, PassportItem[]>;
  tech_requirements: { text: string; source: PassportSource; method: string }[];
  sheets: PassportSheet[];
  /** Листов нет: reread — файл прочитан до D2; not_built — рисовать нечего или файл не прочитан; failed — не построены
   *  или не сохранены; quota — не поместились в квоту; not_supported — у формата листа нет (zapusk#296) */
  sheets_hint: SheetsHint | null;
  /** Причина из skipped.json (zapusk#296); старый сервер поля не присылает */
  sheets_reason?: SheetsReason | null;
  /** Итог чтения: значений документа, найдено, но не разобрано (сумма errors[].count), коды errors без повторов;
   *  старый сервер поля не присылает */
  read?: { parsed: number; unparsed: number; reasons: string[] } | null;
  /** .cdw/.frw/.spw: в файле есть миниатюра — GET /user-files/{id}/thumbnail (PNG) */
  has_thumbnail?: boolean;
  /** Пара .cdw+PDF: поля есть только у .cdw и только при флаге сервера */
  pair?: CdwPdfPair | null;
  pair_candidates?: CdwPdfCandidate[];
  pair_broken?: boolean;
  can_download?: boolean;
  sheets_from?: "pdf";
  pdf_file_id?: string;
}

export type SheetsHint = "reread" | "not_built" | "failed" | "quota" | "not_supported";
export type SheetsReason = "empty" | "read_error" | "write_error" | "limits" | "timeout" | "render_error" | "invalid" | "quota";
