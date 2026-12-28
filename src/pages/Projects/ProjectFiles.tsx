import { useMemo, useRef, useState, type DragEvent } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { FolderOpen, Upload } from "lucide-react";
import { baseApi } from "../../api/baseApi";
import { useGetUserFilesQuery } from "../../api/repository/UserFilesApi";
import { useGetProjectMembersQuery, type Project, type UserRef } from "../../api/repository/ProjectsApi";
import type { DuplicateRef, UserFile } from "../../types/apiTypes/UserFilesTypes";
import { acceptedNow, CLOSED_EXTENSIONS } from "../../userFiles/formats";
import ClosedFormatHint from "../../userFiles/ClosedFormatHint";
import { DeleteFileModal, FileRow, UploadList } from "../../userFiles/fileParts";
import { DownloadButton, FileThumb, ImagePreview } from "../../userFiles/ImagePreview";
import { canPreview } from "../../userFiles/fileBlob";
import { useFileFeatures } from "../../userFiles/fileFeatures";
import { extList, useFileUploads, useUploadLimits } from "../../userFiles/uploads";
import { updateScoped, useScopedUploads } from "../../userFiles/uploadStore";
import { formatDate, formatSize } from "../../userFiles/texts";
import { sameUserId } from "../../utils/userId";
import { deleteText } from "../../projects/files";
import { card, primary } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// Вкладка «Файлы» проекта: те же файлы, что в «Моих файлах» этого проекта (POST, GET ?project_id, DELETE /user-files).
// Загружают owner, architect, engineer (kb_add, 9.6.2); удалить файл может владелец проекта или загрузивший.
// Наблюдатель, аудитор и архивный проект — только чтение. Окончательно права проверяет сервер.

const WRITERS = ["owner", "architect", "engineer"];

/** «В задачах: #3, #7» — ссылки на карточки задач; файл без задач — строки нет */
function FileTasks({ projectId, file }: { projectId: string; file: UserFile }) {
  if (!file.tasks?.length) return null;
  return (
    <p data-file-tasks className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
      <span>{t("В задачах:")}</span>
      {file.tasks.map((task) => (
        <Link key={task.id} to={`/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`} data-file-task={task.id} title={task.title}
          className="inline-flex max-w-52 items-center rounded-full bg-panel-2 px-2 py-0.5 text-ink-2 ring-1 ring-line hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
          <span className="truncate">#{task.number} {task.title}</span>
        </Link>
      ))}
    </p>
  );
}

export default function ProjectFiles({ project, myId }: { project: Project; myId?: string }) {
  const dispatch = useDispatch();
  const archived = project.status === "archived";
  const isOwner = project.my_role === "owner";
  const files = useGetUserFilesQuery(project.id);
  // Файлы задач, скачивание, вложения без чтения — только если сервер их включил (features); иначе вкладка прежняя
  const features = useFileFeatures(files.data);
  // Права — из флагов ответа (can_upload, can_delete); старый сервер их не присылает — тогда по роли и архиву
  const canUpload = files.data?.can_upload ?? (!archived && WRITERS.includes(project.my_role));
  const canDelete = (file: UserFile) => file.can_delete ?? (canUpload && (isOwner || sameUserId(file.uploaded_by, myId)));

  const items = useMemo(() => files.data?.items ?? [], [files.data]);
  // Пока файлы в очереди или читаются — вторая подписка опрашивает список раз в 3 с
  const pending = items.some((f) => f.status === "queued" || f.status === "reading");
  useGetUserFilesQuery(project.id, { skip: !pending, pollingInterval: 3000 });

  const members = useGetProjectMembersQuery(project.id);
  const people = useMemo(() => {
    const map = new Map<string, UserRef>();
    map.set(project.owner.id, project.owner);
    for (const m of members.data?.items ?? []) map.set(m.user.id, m.user);
    return map;
  }, [members.data, project.owner]);
  /** «Кто и когда»: вы, @id участника или «бывший участник» (загрузивший уже не в проекте) */
  const byline = (file: UserFile) => {
    const date = formatDate(file.created_at);
    if (!file.uploaded_by) return date;
    if (sameUserId(file.uploaded_by, myId)) return t("загрузили вы, {date}", { date });
    const user = [...people.values()].find((u) => sameUserId(u.id, file.uploaded_by));
    return user ? t("загрузил(а) @{handle}, {date}", { handle: user.handle, date }) : t("загрузил(а) бывший участник, {date}", { date });
  };

  // Счётчик у вкладки (files_count) и в списке проектов — из ответа сервера после загрузки и удаления
  // и files_count у задач: удалённый файл открепляется от всех задач
  const refreshCount = () => dispatch(baseApi.util.invalidateTags([
    { type: "Projects", id: project.id }, { type: "Projects", id: "LIST" }, { type: "Projects", id: `${project.id}:tasks` },
  ]));
  const limits = useUploadLimits(false);
  // Загрузки в задачи этого проекта, начатые из карточки задачи: идут и после её закрытия, их ход виден здесь
  const taskUploads = useScopedUploads({ projectId: project.id }, true);
  const hideTaskUpload = (uid: string) => {
    const u = taskUploads.find((x) => x.uid === uid);
    if (u) updateScoped(u, (prev) => prev.filter((x) => x.uid !== uid));
  };
  const { uploads, hints, addFiles, hideUpload, hideHint } = useFileUploads({
    limits, resolveProject: async () => project.id, onUploaded: refreshCount, byServerList: true,
  });
  // Форматы — из GET /user-files/formats: новые форматы сервера (JPG, PNG, TXT…) появятся здесь сами
  // Пока список форматов грузится, окно выбора без фильтра: выбранные файлы дождутся списка сервера
  const accepted = limits.serverAccepted ?? acceptedNow(limits.enabledOptional);
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<UserFile | null>(null);
  const [preview, setPreview] = useState<UserFile | null>(null);
  // Дубль (409 duplicate_file): найденный файл в этом же проекте — раскрываем его строку на месте
  const openDuplicate = (ref: DuplicateRef) => {
    setOpenId(ref.id);
    requestAnimationFrame(() => document.querySelector(`[data-file="${CSS.escape(ref.id)}"]`)?.scrollIntoView({ block: "center" }));
  };
  const [rowErrors, setRowErrors] = useState<Record<string, string | null>>({});
  const pick = () => inputRef.current?.click();

  const dropProps = canUpload ? {
    onDragOver: (event: DragEvent) => { event.preventDefault(); setDrag(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag(false); },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDrag(false);
      if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
    },
  } : {};

  const status = (files.error as FetchBaseQueryError | undefined)?.status;
  const notConnected = status === 404 || status === 405 || status === 501;
  const empty = files.isSuccess && items.length === 0;
  const formatsLine = t("{list} — до {size} каждый", { list: extList(accepted), size: formatSize(limits.maxBytes) });
  const storedLine = limits.storedOnly.length ? `. ${t("{list} хранятся без чтения.", { list: extList(limits.storedOnly) })}` : "";

  return (
    <section data-testid="project-files" aria-labelledby="project-files-title" {...dropProps} data-drag={drag || undefined}
      className={`rounded-2xl transition-shadow ${drag ? "ring-2 ring-accent ring-offset-4 ring-offset-bg" : ""}`}>
      <h2 id="project-files-title" className="sr-only">{t("Файлы проекта")}</h2>
      <input ref={inputRef} type="file" multiple hidden data-file-input accept={limits.loading ? undefined : [...accepted, ...CLOSED_EXTENSIONS].join(",")}
        onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.target.value = ""; }} />

      {!canUpload && (
        <p role="note" data-files-readonly className="mb-3 rounded-2xl bg-panel px-4 py-3 text-sm text-muted ring-1 ring-line/70">
          {archived ? t("Проект в архиве: файлы можно только открыть.")
            : t("У вас доступ только для чтения: загружать файлы могут владелец, архитекторы и инженеры проекта.")}
        </p>
      )}

      {canUpload && !empty && !notConnected && (
        <div data-files-toolbar className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" data-action="upload-file" onClick={pick} className={primary}>
            <Upload aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Загрузить файл")}
          </button>
          <p className="min-w-0 flex-1 basis-60 text-xs text-muted">{t("Или перетащите файлы сюда.")} {formatsLine}{storedLine}</p>
        </div>
      )}

      {hints.length > 0 && <div className="mb-3 space-y-2">{hints.map((h) => (
        <ClosedFormatHint key={h.uid} name={h.name} cad={h.cad} drawing={h.drawing} onClose={() => hideHint(h.uid)} />
      ))}</div>}
      <UploadList uploads={taskUploads} onHide={hideTaskUpload} notes className="mb-3 space-y-2" />
      <UploadList uploads={uploads} onHide={hideUpload} onOpenFile={openDuplicate} className="mb-3 space-y-2" />

      {notConnected ? (
        <p data-not-connected className={`${card} text-sm text-muted`}>{t("Загрузка файлов на сервере пока не включена.")}</p>
      ) : files.isError ? (
        <p role="alert" data-files-error className={`${card} text-sm text-danger`}>
          {t("Не удалось загрузить список файлов.")}{" "}
          <button type="button" onClick={() => void files.refetch()} className="font-medium text-accent-text underline">{t("Повторить")}</button>
        </p>
      ) : files.isLoading ? (
        <p className="py-6 text-center text-sm text-muted">{t("Загрузка…")}</p>
      ) : empty ? (
        <div data-files-empty className={`${card} flex flex-col items-center px-4 py-8 text-center ${drag ? "bg-accent-soft" : ""}`}>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><FolderOpen aria-hidden="true" className="h-6 w-6" strokeWidth={1.6} /></span>
          <p className="mt-3 text-[15px] font-medium text-ink">{t("В проекте пока нет файлов")}</p>
          <p className="mt-1 max-w-md text-sm text-muted">
            {canUpload ? t("Расчётные записки, чертежи, таблицы и модели видят все участники проекта. Перетащите файлы сюда или выберите их.")
              : t("Когда участники загрузят файлы, они появятся здесь.")}
          </p>
          {canUpload && (
            <>
              <button type="button" data-action="upload-file" onClick={pick} className={`${primary} mt-4`}>
                <Upload aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />{t("Загрузить файл")}
              </button>
              <p className="mt-2 text-xs text-muted">{formatsLine}{storedLine}</p>
            </>
          )}
        </div>
      ) : (
        <ul data-files-list aria-label={t("Файлы проекта")} className="space-y-2">
          {items.map((file) => (
            <FileRow key={file.id} file={file} canEdit={canUpload} canDelete={canDelete(file)} open={openId === file.id}
              meta={<>{formatSize(file.size)} · {byline(file)}</>}
              icon={canPreview(file) ? <FileThumb file={file} onOpen={() => setPreview(file)} /> : undefined}
              actions={features.download && <DownloadButton file={file} compact onError={(text) => setRowErrors((prev) => ({ ...prev, [file.id]: text }))} />}
              extra={<>
                {features.taskFiles && <FileTasks projectId={project.id} file={file} />}
                {rowErrors[file.id] && <p role="alert" data-download-error className="mt-1 text-xs text-danger">{rowErrors[file.id]}</p>}
              </>}
              onToggle={() => setOpenId((prev) => (prev === file.id ? null : file.id))} onDelete={() => setDeleting(file)} />
          ))}
        </ul>
      )}
      {items.length > 0 && canUpload && (
        <p className="mt-3 text-xs text-muted">{isOwner ? t("Удалить можно любой файл проекта.") : t("Удалить можно только файлы, которые загрузили вы.")}</p>
      )}

      {deleting && (
        <DeleteFileModal file={deleting}
          text={deleteText(deleting)}
          onCancel={() => setDeleting(null)}
          onDone={() => { if (openId === deleting.id) setOpenId(null); setDeleting(null); refreshCount(); }} />
      )}
      {preview && <ImagePreview file={preview} onClose={() => setPreview(null)} />}
    </section>
  );
}
