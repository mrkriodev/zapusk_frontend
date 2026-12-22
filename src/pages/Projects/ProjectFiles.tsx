import { useMemo, useRef, useState, type DragEvent } from "react";
import { useDispatch } from "react-redux";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { FolderOpen, Upload } from "lucide-react";
import { baseApi } from "../../api/baseApi";
import { useGetUserFilesQuery } from "../../api/repository/UserFilesApi";
import { useGetProjectMembersQuery, type Project, type UserRef } from "../../api/repository/ProjectsApi";
import type { UserFile } from "../../types/apiTypes/UserFilesTypes";
import { acceptedNow, CLOSED_EXTENSIONS } from "../../userFiles/formats";
import ClosedFormatHint from "../../userFiles/ClosedFormatHint";
import { DeleteFileModal, FileRow, UploadList } from "../../userFiles/fileParts";
import { extList, useFileUploads, useUploadLimits } from "../../userFiles/uploads";
import { formatDate, formatSize } from "../../userFiles/texts";
import { sameUserId } from "../../utils/userId";
import { card, primary } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// Вкладка «Файлы» проекта: те же файлы, что в «Моих файлах» этого проекта (POST, GET ?project_id, DELETE /user-files).
// Загружают owner, architect, engineer (kb_add, 9.6.2); удалить файл может владелец проекта или загрузивший.
// Наблюдатель, аудитор и архивный проект — только чтение. Окончательно права проверяет сервер.

const WRITERS = ["owner", "architect", "engineer"];

export default function ProjectFiles({ project, myId }: { project: Project; myId?: string }) {
  const dispatch = useDispatch();
  const archived = project.status === "archived";
  const isOwner = project.my_role === "owner";
  const files = useGetUserFilesQuery(project.id);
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
  const refreshCount = () => dispatch(baseApi.util.invalidateTags([{ type: "Projects", id: project.id }, { type: "Projects", id: "LIST" }]));
  const limits = useUploadLimits(false);
  const { uploads, hints, addFiles, hideUpload, hideHint } = useFileUploads({
    limits, resolveProject: async () => project.id, onUploaded: refreshCount, byServerList: true,
  });
  // Форматы — из GET /user-files/formats: новые форматы сервера (JPG, PNG, TXT…) появятся здесь сами
  const accepted = limits.serverAccepted ?? acceptedNow(limits.enabledOptional);
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<UserFile | null>(null);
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

  return (
    <section data-testid="project-files" aria-labelledby="project-files-title" {...dropProps} data-drag={drag || undefined}
      className={`rounded-2xl transition-shadow ${drag ? "ring-2 ring-accent ring-offset-4 ring-offset-bg" : ""}`}>
      <h2 id="project-files-title" className="sr-only">{t("Файлы проекта")}</h2>
      <input ref={inputRef} type="file" multiple hidden data-file-input accept={[...accepted, ...CLOSED_EXTENSIONS].join(",")}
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
          <p className="min-w-0 flex-1 basis-60 text-xs text-muted">{t("Или перетащите файлы сюда.")} {formatsLine}</p>
        </div>
      )}

      {hints.length > 0 && <div className="mb-3 space-y-2">{hints.map((h) => (
        <ClosedFormatHint key={h.uid} name={h.name} cad={h.cad} drawing={h.drawing} onClose={() => hideHint(h.uid)} />
      ))}</div>}
      <UploadList uploads={uploads} onHide={hideUpload} className="mb-3 space-y-2" />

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
              <p className="mt-2 text-xs text-muted">{formatsLine}</p>
            </>
          )}
        </div>
      ) : (
        <ul data-files-list aria-label={t("Файлы проекта")} className="space-y-2">
          {items.map((file) => (
            <FileRow key={file.id} file={file} canEdit={canUpload} canDelete={canDelete(file)} open={openId === file.id}
              meta={<>{formatSize(file.size)} · {byline(file)}</>}
              onToggle={() => setOpenId((prev) => (prev === file.id ? null : file.id))} onDelete={() => setDeleting(file)} />
          ))}
        </ul>
      )}
      {items.length > 0 && canUpload && (
        <p className="mt-3 text-xs text-muted">{isOwner ? t("Удалить можно любой файл проекта.") : t("Удалить можно только файлы, которые загрузили вы.")}</p>
      )}

      {deleting && (
        <DeleteFileModal file={deleting}
          text={t("Файл «{name}» будет удалён из проекта безвозвратно, у всех участников. Удалятся и фрагменты из поиска, и подтверждённые значения.", { name: deleting.name })}
          onCancel={() => setDeleting(null)}
          onDone={() => { if (openId === deleting.id) setOpenId(null); setDeleting(null); refreshCount(); }} />
      )}
    </section>
  );
}
