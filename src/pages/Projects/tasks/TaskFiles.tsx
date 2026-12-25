import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { Link2, Paperclip, Search, Trash2, Undo2, Unlink, Upload } from "lucide-react";
import { baseApi } from "../../../api/baseApi";
import { useGetUserFilesQuery } from "../../../api/repository/UserFilesApi";
import { useAttachTaskFileMutation, useDetachTaskFileMutation, useGetTaskFilesQuery } from "../../../api/repository/TaskFilesApi";
import type { Project } from "../../../api/repository/ProjectsApi";
import type { Task } from "../../../api/repository/ProjectTasksApi";
import type { TaskFile, UserFile } from "../../../types/apiTypes/UserFilesTypes";
import { fmtDateTime } from "../../../projects/roles";
import { deleteText, taskFileError, taskUploadError } from "../../../projects/files";
import { secondary } from "../../../projects/styles";
import { CLOSED_EXTENSIONS, acceptedNow } from "../../../userFiles/formats";
import ClosedFormatHint from "../../../userFiles/ClosedFormatHint";
import { DeleteFileModal, KindIcon, StatusIcon, UploadList } from "../../../userFiles/fileParts";
import { DownloadButton, FileThumb, ImagePreview } from "../../../userFiles/ImagePreview";
import { canView } from "../../../userFiles/fileBlob";
import { trapTab } from "../../../userFiles/focusTrap";
import { useFileUploads, useUploadLimits } from "../../../userFiles/uploads";
import { formatSize, STATUS_LABEL } from "../../../userFiles/texts";
import { t } from "../../../i18n/i18n";

// Файлы задачи (zapusk docs/contracts/project_files.md, §3). Права — только из флагов ответа: can_upload и can_attach
// у списка, can_detach и can_delete у файла. Два разных действия: «Убрать из задачи» (файл остаётся в проекте) и
// «Удалить из проекта» (файл удаляется у всех и из всех задач, с подтверждением).

const iconBtn = "rounded-full p-2 text-muted transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";

export default function TaskFiles({ project, task }: { project: Project; task: Task }) {
  const dispatch = useDispatch();
  const args = { projectId: project.id, taskId: task.id };
  const q = useGetTaskFilesQuery(args);
  // Удалённые из проекта файлы убираем сразу после ответа сервера, не дожидаясь нового списка задачи
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const items = useMemo(() => (q.data?.items ?? []).filter((f) => !gone.has(f.id)), [q.data, gone]);
  const canUpload = q.data?.can_upload === true;
  const canAttach = q.data?.can_attach === true;
  const pending = items.some((f) => f.status === "queued" || f.status === "reading");
  useGetTaskFilesQuery(args, { skip: !pending, pollingInterval: 3000 });

  const [attachFile, attaching] = useAttachTaskFileMutation();
  const [detachFile, detaching] = useDetachTaskFileMutation();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ file: TaskFile } | null>(null);
  const [deleting, setDeleting] = useState<TaskFile | null>(null);
  const [preview, setPreview] = useState<UserFile | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string | null>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);

  // files_count задачи, «в каких задачах» у файлов проекта, счётчик вкладки «Файлы»
  const refresh = () => dispatch(baseApi.util.invalidateTags([
    { type: "UserFiles", id: `task-files-${task.id}` }, { type: "UserFiles", id: "list" },
    { type: "Projects", id: `${project.id}:tasks` }, { type: "Projects", id: project.id }, { type: "Projects", id: "LIST" },
  ]));
  const limits = useUploadLimits(!canUpload);
  // Загрузка в задачу не прерывается закрытием карточки: очередь в общем хранилище, ход виден и на вкладке «Файлы»
  const { uploads, hints, addFiles, hideUpload, hideHint } = useFileUploads({
    limits, resolveProject: async () => project.id, onUploaded: refresh, byServerList: true, taskId: task.id,
    background: { projectId: project.id, taskId: task.id }, note: t("В задачу #{n}", { n: task.number }), mapError: taskUploadError,
  });
  // Пока список форматов грузится, окно выбора без фильтра: выбранные файлы дождутся списка сервера
  const accepted = limits.serverAccepted ?? acceptedNow(limits.enabledOptional);

  const doDetach = async (file: TaskFile) => {
    setError(null); setNotice(null);
    try {
      await detachFile({ ...args, fileId: file.id }).unwrap();
      setNotice({ file });
    } catch (e) {
      setError(taskFileError(e));
      // файла в задаче уже нет (убрали в другой вкладке) — список как после открепления
      if ((e as { status?: unknown } | null)?.status === 404) refresh();
    }
  };
  const doAttach = async (file: UserFile) => {
    setError(null); setNotice(null);
    try {
      await attachFile({ ...args, fileId: file.id }).unwrap();
    } catch (e) {
      setError(taskFileError(e));
    }
  };
  const busy = attaching.isLoading || detaching.isLoading;

  return (
    <section data-testid="task-files" aria-labelledby="task-files-title">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <h3 id="task-files-title" className="mr-auto flex items-center gap-1.5 text-sm font-medium text-ink">
          <Paperclip aria-hidden="true" className="h-4 w-4 text-muted" strokeWidth={1.8} />{t("Файлы")}
          {q.data && <span data-task-files-count className="text-xs font-normal text-muted">{items.length}</span>}
        </h3>
        {canAttach && (
          <button ref={attachRef} type="button" data-action="attach-file" aria-expanded={picking} onClick={() => setPicking((v) => !v)} className={secondary}>
            <Link2 aria-hidden="true" className="h-3.5 w-3.5" />{t("Прикрепить из проекта")}
          </button>
        )}
        {canUpload && (
          <button type="button" data-action="upload-task-file" onClick={() => inputRef.current?.click()} className={secondary}>
            <Upload aria-hidden="true" className="h-3.5 w-3.5" />{t("Загрузить")}
          </button>
        )}
        {canUpload && <input ref={inputRef} type="file" multiple hidden data-task-file-input accept={limits.loading ? undefined : [...accepted, ...CLOSED_EXTENSIONS].join(",")}
          onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />}
      </div>

      {hints.length > 0 && <div className="mb-2 space-y-2">{hints.map((h) => (
        <ClosedFormatHint key={h.uid} name={h.name} cad={h.cad} drawing={h.drawing} onClose={() => hideHint(h.uid)} />
      ))}</div>}
      <UploadList uploads={uploads} onHide={hideUpload} className="mb-2 space-y-2" />

      {picking && canAttach && <AttachPicker projectId={project.id} attached={items} busy={busy} onPick={(f) => void doAttach(f)}
        onClose={() => { setPicking(false); attachRef.current?.focus(); }} />}

      {error && <p role="alert" data-task-files-error className="mb-2 text-xs text-danger">{error}</p>}
      {notice && (
        <p role="status" data-detached className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-panel-2 px-3 py-2 text-xs text-ink-2">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t("«{name}» убран из задачи и остался в файлах проекта.", { name: notice.file.name })}</span>
          {canAttach && (
            <button type="button" data-action="undo-detach" disabled={busy} onClick={() => { const f = notice.file; setNotice(null); void doAttach(f); }}
              className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline">
              <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />{t("Вернуть")}
            </button>
          )}
        </p>
      )}

      {q.isError ? (
        <p role="alert" className="text-xs text-danger">
          {t("Не удалось загрузить файлы задачи.")}{" "}
          <button type="button" onClick={() => void q.refetch()} className="font-medium text-accent-text underline">{t("Повторить")}</button>
        </p>
      ) : q.isLoading ? (
        <p className="text-xs text-muted">{t("Загрузка…")}</p>
      ) : items.length === 0 ? (
        <p data-task-files-empty className="text-sm text-muted">{canUpload || canAttach ? t("Файлов нет. Загрузите новый или прикрепите файл проекта.") : t("Файлов нет.")}</p>
      ) : (
        <ul data-task-files-list className="divide-y divide-line rounded-2xl bg-panel ring-1 ring-line/70">
          {items.map((file) => (
            <li key={file.id} data-task-file={file.id} data-status={file.status} className="flex items-start gap-3 px-3 py-2.5">
              {canView(file) ? <FileThumb file={file} onOpen={() => setPreview(file)} />
                : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-panel-2 text-ink-2"><KindIcon file={file} /></span>}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{file.name}</p>
                <p data-task-file-meta className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">
                  {formatSize(file.size)} · {file.attached_by ? t("прикрепил(а) @{handle}, {date}", { handle: file.attached_by.handle, date: fmtDateTime(file.attached_at) }) : t("прикреплён {date}", { date: fmtDateTime(file.attached_at) })}
                </p>
                {!file.stored_only && file.status !== "ready" && (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-ink-2"><StatusIcon status={file.status} />{t(STATUS_LABEL[file.status])}</p>
                )}
                {rowErrors[file.id] && <p role="alert" className="mt-0.5 text-xs text-danger">{rowErrors[file.id]}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5">
                <DownloadButton file={file} compact onError={(text) => setRowErrors((prev) => ({ ...prev, [file.id]: text }))} />
                {file.can_detach && (
                  <button type="button" data-detach disabled={busy} onClick={() => void doDetach(file)} title={t("Убрать из задачи")}
                    aria-label={t("Убрать «{name}» из задачи — файл останется в проекте", { name: file.name })}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
                    <Unlink aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} /><span className="max-sm:sr-only">{t("Убрать из задачи")}</span>
                  </button>
                )}
                {file.can_delete && (
                  <button type="button" data-delete-from-project onClick={() => setDeleting(file)} title={t("Удалить файл из проекта")}
                    aria-label={t("Удалить «{name}» из проекта", { name: file.name })} className={`${iconBtn} hover:bg-danger-soft hover:text-danger`}>
                    <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {deleting && (
        <DeleteFileModal file={deleting} title={t("Удалить файл из проекта?")} text={deleteText(deleting, true)}
          onCancel={() => setDeleting(null)} onDone={() => { const id = deleting.id; setGone((prev) => new Set(prev).add(id)); setDeleting(null); refresh(); }} />
      )}
      {preview && <ImagePreview file={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}

/** Выбор уже загруженного файла проекта: только те, что ещё не в задаче; поиск по имени, если файлов много */
function AttachPicker({ projectId, attached, busy, onPick, onClose }: {
  projectId: string; attached: TaskFile[]; busy: boolean; onPick: (file: UserFile) => void; onClose: () => void;
}) {
  const files = useGetUserFilesQuery(projectId);
  const [query, setQuery] = useState("");
  const taken = new Set(attached.map((f) => f.id));
  const all = (files.data?.items ?? []).filter((f) => !taken.has(f.id));
  const shown = query.trim() ? all.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase())) : all;
  const boxRef = useRef<HTMLDivElement>(null);
  const ready = files.isSuccess || files.isError;
  // Открыли выбор — фокус внутрь: на поиск, иначе на первый файл, иначе на «Готово»; Tab ходит по кругу внутри
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !ready || box.contains(document.activeElement)) return;
    box.querySelector<HTMLElement>("input, [data-attach]:not([disabled]), [data-attach-done]")?.focus();
  }, [ready]);
  return (
    <div ref={boxRef} data-attach-picker role="group" aria-label={t("Прикрепить файл проекта")} className="mb-2 rounded-2xl bg-panel-2 p-2 ring-1 ring-line"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } else trapTab(e, boxRef.current); }}>
      {(files.data?.items.length ?? 0) > 6 && (
        <label className="mb-2 flex items-center gap-2 rounded-xl bg-card px-3 ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-accent">
          <Search aria-hidden="true" className="h-4 w-4 text-muted" />
          <span className="sr-only">{t("Найти файл")}</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Найти файл")} className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-subtle" />
        </label>
      )}
      {files.isLoading && <p className="px-2 py-1.5 text-xs text-muted">{t("Загрузка…")}</p>}
      {files.isError && <p role="alert" className="px-2 py-1.5 text-xs text-danger">{t("Не удалось загрузить список файлов.")}</p>}
      {files.isSuccess && shown.length === 0 && (
        <p data-attach-empty className="px-2 py-1.5 text-xs text-muted">
          {all.length ? t("Ничего не нашлось.") : (files.data.items.length ? t("Все файлы проекта уже в задаче.") : t("В проекте пока нет файлов."))}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="max-h-56 space-y-0.5 overflow-y-auto thin-scroll">
          {shown.map((file) => (
            <li key={file.id}>
              <button type="button" data-attach={file.id} disabled={busy} onClick={() => onPick(file)}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm text-ink transition-colors hover:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
                <span className="text-ink-2"><KindIcon file={file} /></span>
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatSize(file.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex justify-end">
        <button type="button" data-attach-done onClick={onClose} className="rounded-full px-3 py-1 text-xs text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">{t("Готово")}</button>
      </div>
    </div>
  );
}
