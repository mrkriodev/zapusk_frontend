import { API_BASE_URL, baseApi } from "../baseApi";
import { authHeaders } from "../authHeaders";
import type {
  CdwPdfPairState, ChatUploadResult, ConfirmValuesRequest, DuplicateRef, ConfirmedValueList, ConversationAttachmentList, EngineeringDocument, LabTransfer, PartPassport, Project, ProjectList, UserFile, UserFileFormats, UserFileList,
} from "../../types/apiTypes/UserFilesTypes";

// T146: «Мои файлы» — личное ядро знаний. Контракт T146-A (api/openapi.yaml, тег user-files), только аккаунт по Bearer.
// Удаление файла каскадно удаляет документ, подтверждённые значения и фрагменты user_kb.
export const userFilesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProjects: builder.query<ProjectList, void>({
      query: () => "/projects",
      providesTags: [{ type: "UserFiles", id: "projects" }],
    }),
    createProject: builder.mutation<Project, { title: string }>({
      query: (body) => ({ url: "/projects", method: "POST", body }),
      // P1: проекты файлов и «Проекты» (9.6) — одна сущность, сбрасываем оба списка
      invalidatesTags: [{ type: "UserFiles", id: "projects" }, { type: "Projects", id: "LIST" }],
    }),
    /** Удаление проекта владельцем (zapusk #174). Без cascade пустой проект удаляется, с файлами — 409 project_not_empty
     *  с их числом (detail.files); cascade=true — вместе с файлами, их фрагментами и значениями. 409 project_busy — файлы
     *  ещё читаются или индексируются; 503 delete_failed — сервер не смог убрать фрагменты из поиска, ничего не удалено. */
    deleteProject: builder.mutation<void, { id: string; cascade?: boolean }>({
      query: ({ id, cascade }) => ({ url: `/projects/${encodeURIComponent(id)}${cascade ? "?cascade=files" : ""}`, method: "DELETE" }),
      invalidatesTags: (_r, error) => (error && (error as { status?: unknown }).status !== 404 ? [] : [
        { type: "UserFiles", id: "projects" }, { type: "UserFiles", id: "list" }, { type: "Projects", id: "LIST" },
      ]),
    }),
    /** T177: какие форматы сервер читает сейчас (флаги чтения CDW/SPW/DXF/DWG и др.); 404 — «Мои файлы» выключены на сервере */
    getUserFileFormats: builder.query<UserFileFormats, void>({
      query: () => "/user-files/formats",
      providesTags: [{ type: "UserFiles", id: "formats" }],
    }),
    getUserFiles: builder.query<UserFileList, string | void>({
      query: (projectId) => (projectId ? `/user-files?project_id=${encodeURIComponent(projectId)}` : "/user-files"),
      providesTags: [{ type: "UserFiles", id: "list" }],
    }),
    /** Один файл — для проверки ссылки из уведомления (дешевле, чем весь список проекта) */
    getUserFile: builder.query<UserFile, string>({
      query: (id) => `/user-files/${encodeURIComponent(id)}`,
      providesTags: (_r, _e, id) => [{ type: "UserFiles", id: `file-${id}` }],
    }),
    getUserFileDocument: builder.query<EngineeringDocument, string>({
      query: (id) => `/user-files/${encodeURIComponent(id)}/document`,
      providesTags: (_r, _e, id) => [{ type: "UserFiles", id: `doc-${id}` }],
    }),
    getUserFileValues: builder.query<ConfirmedValueList, string>({
      query: (id) => `/user-files/${encodeURIComponent(id)}/values`,
      providesTags: (_r, _e, id) => [{ type: "UserFiles", id: `values-${id}` }],
    }),
    confirmUserFileValues: builder.mutation<ConfirmedValueList, { id: string } & ConfirmValuesRequest>({
      query: ({ id, values }) => ({ url: `/user-files/${encodeURIComponent(id)}/values`, method: "POST", body: { values } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "UserFiles", id: `values-${id}` }, { type: "UserFiles", id: "list" },
        { type: "UserFiles", id: `passport-${id}` }],
    }),
    /** D2: технический паспорт детали (zapusk.part_passport/1) — за флагом сервера USER_FILES_PASSPORT (иначе 404 feature_disabled) */
    getUserFilePassport: builder.query<PartPassport, string>({
      query: (id) => `/user-files/${encodeURIComponent(id)}/passport`,
      providesTags: (_r, _e, id) => [{ type: "UserFiles", id: `passport-${id}` }],
    }),
    /** Пара «.cdw + PDF»: выбор PDF (422 pair_not_candidate, 404 feature_disabled) и разрыв. Паспорт и листы .cdw
     *  после этого отдаются заново: при паре листы и рамки — из PDF */
    pairUserFilePdf: builder.mutation<CdwPdfPairState, { id: string; pdf_file_id: string }>({
      query: ({ id, pdf_file_id }) => ({ url: `/user-files/${encodeURIComponent(id)}/pair`, method: "POST", body: { pdf_file_id } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "UserFiles", id: `passport-${id}` }],
    }),
    unpairUserFilePdf: builder.mutation<CdwPdfPairState, string>({
      query: (id) => ({ url: `/user-files/${encodeURIComponent(id)}/pair`, method: "DELETE" }),
      invalidatesTags: (_r, _e, id) => [{ type: "UserFiles", id: `passport-${id}` }],
    }),
    /** force — владелец проекта снимает и чужие привязки (после 409 file_in_use, USER_FILES_DEDUP) */
    deleteUserFile: builder.mutation<void, string | { id: string; force?: boolean }>({
      query: (arg) => {
        const { id, force } = typeof arg === "string" ? { id: arg, force: false } : arg;
        return { url: `/user-files/${encodeURIComponent(id)}${force ? "?force=true" : ""}`, method: "DELETE" };
      },
      // связи с задачами снимаются каскадом — списки файлов задач тоже
      invalidatesTags: [{ type: "UserFiles", id: "list" }, { type: "UserFiles", id: "task-files" }],
    }),
    /** Перечитать файл (владелец проекта, zapusk #103). Есть подтверждённые значения — без force 409 confirmed_values
     *  с их числом (detail.confirmed); с force=true они сбрасываются (confirmed_reset в ответе). */
    rereadUserFile: builder.mutation<UserFile & { confirmed_reset?: number }, { id: string; force?: boolean }>({
      query: ({ id, force }) => ({ url: `/user-files/${encodeURIComponent(id)}/reread${force ? "?force=true" : ""}`, method: "POST" }),
      invalidatesTags: (_r, error, { id }) => (error ? [] : [
        { type: "UserFiles", id: "list" }, { type: "UserFiles", id: `doc-${id}` }, { type: "UserFiles", id: `values-${id}` },
        { type: "UserFiles", id: `passport-${id}` },
      ]),
    }),
    /** Подтверждённые значения с ключом словаря → confirmed_fields черновика Лаборатории */
    /** value_ids (T184) — только отмеченные в карточке «Как я понял» значения документа */
    sendFileToLab: builder.mutation<LabTransfer, { id: string; conversation_id: string; expected_draft_revision?: number; value_ids?: string[] }>({
      query: ({ id, ...body }) => ({ url: `/user-files/${encodeURIComponent(id)}/to-lab`, method: "POST", body }),
      invalidatesTags: (r) => (r ? [{ type: "Conversations", id: r.conversation_id }, "Conversations"] : []),
    }),
    /** T184: вложения диалога со статусом чтения; фронт опрашивает раз в 2 с, пока что-то читается */
    getConversationAttachments: builder.query<ConversationAttachmentList, string>({
      query: (conversationId) => `/conversations/${encodeURIComponent(conversationId)}/attachments`,
      providesTags: (_r, _e, id) => [{ type: "UserFiles", id: `attachments-${id}` }],
    }),
    /** T184: приложить уже загруженный файл к диалогу (идемпотентно: created=false — связь уже была) */
    attachUserFile: builder.mutation<ChatUploadResult, { id: string; conversation_id: string }>({
      query: ({ id, conversation_id }) => ({ url: `/user-files/${encodeURIComponent(id)}/attach`, method: "POST", body: { conversation_id } }),
      invalidatesTags: (_r, error, { conversation_id }) => (error ? [] : [
        { type: "UserFiles", id: `attachments-${conversation_id}` }, { type: "Conversations", id: conversation_id },
      ]),
    }),
    /** Убрать файл из своего диалога, не удаляя его (USER_FILES_DEDUP; 404 attachment_not_found — связи уже нет) */
    detachConversationFile: builder.mutation<void, { conversation_id: string; id: string }>({
      query: ({ conversation_id, id }) => ({
        url: `/conversations/${encodeURIComponent(conversation_id)}/attachments/${encodeURIComponent(id)}`, method: "DELETE",
      }),
      invalidatesTags: (_r, _e, { conversation_id }) => [
        { type: "UserFiles", id: `attachments-${conversation_id}` }, { type: "Conversations", id: conversation_id },
      ],
    }),
  }),
});

export const {
  useGetProjectsQuery, useCreateProjectMutation, useGetUserFilesQuery, useGetUserFileDocumentQuery,
  useGetUserFileValuesQuery, useConfirmUserFileValuesMutation, useDeleteUserFileMutation, useSendFileToLabMutation,
  useRereadUserFileMutation, useGetUserFileFormatsQuery, useGetConversationAttachmentsQuery, useAttachUserFileMutation,
  useGetUserFileQuery, useDeleteProjectMutation, useGetUserFilePassportQuery, useDetachConversationFileMutation,
  usePairUserFilePdfMutation, useUnpairUserFilePdfMutation,
} = userFilesApi;
export const invalidateUserFiles = () => userFilesApi.util.invalidateTags([{ type: "UserFiles", id: "list" }]);

export type UploadHandle<T = UserFile> = { promise: Promise<T>; abort: () => void };

/** T184: куда загружать. Без projectId сервер кладёт файл в проект «Файлы из чатов»; с conversationId —
 *  создаёт сообщение-вложение и ответ «Читаю файл…» в этом диалоге. */
export type UploadTarget = { projectId?: string | null; conversationId?: string | null; taskId?: string | null; asAttachment?: boolean };

export class UploadError extends Error {
  status: number;
  code: string;
  /** 409 duplicate_file: найденный файл (detail.file) */
  duplicate?: DuplicateRef;
  constructor(status: number, code: string, message: string, duplicate?: DuplicateRef) {
    super(message);
    this.status = status;
    this.code = code;
    this.duplicate = duplicate;
  }
}

/** Загрузка с прогрессом (fetch не сообщает о прогрессе отправки — XMLHttpRequest). Ответ 202 — UserFile со status=queued. */
export function uploadUserFile(
  file: File, target: string | UploadTarget, onProgress: (loaded: number, total: number) => void, material?: string | null,
  /** «Сохранить копию» после 409 duplicate_file: новый файл, даже если такой уже есть */
  allowDuplicate = false,
): UploadHandle<ChatUploadResult> {
  const { projectId, conversationId, taskId, asAttachment }: UploadTarget = typeof target === "string" ? { projectId: target } : target;
  const xhr = new XMLHttpRequest();
  const promise = (async () => {
    const headers = await authHeaders();
    return new Promise<ChatUploadResult>((resolve, reject) => {
      xhr.open("POST", `${API_BASE_URL}/user-files`);
      for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
      xhr.responseType = "json";
      xhr.upload.onprogress = (event) => onProgress(event.loaded, event.lengthComputable ? event.total : file.size);
      // Все байты ушли — дальше сервер проверяет файл («Проверка»); последний progress браузер может не прислать
      xhr.upload.onload = () => onProgress(file.size, file.size);
      xhr.onload = () => {
        const body = xhr.response as (ChatUploadResult & { detail?: { code?: string; message?: string; file?: DuplicateRef } | string }) | null;
        if (xhr.status >= 200 && xhr.status < 300 && body) return resolve(body);
        const detail = body?.detail;
        const code = typeof detail === "object" && detail?.code ? detail.code : `http_${xhr.status}`;
        // detail FastAPI 422 при ошибке валидации — массив; показываем только строковое сообщение сервера
        const message = typeof detail === "string" ? detail : typeof detail === "object" && !Array.isArray(detail) && typeof detail?.message === "string" ? detail.message : "";
        const duplicate = code === "duplicate_file" && typeof detail === "object" && detail?.file?.id ? detail.file : undefined;
        reject(new UploadError(xhr.status, code, message, duplicate));
      };
      xhr.onerror = () => reject(new UploadError(0, "network", ""));
      xhr.onabort = () => reject(new UploadError(0, "aborted", ""));
      const body = new FormData();
      if (projectId) body.append("project_id", projectId);
      if (conversationId) body.append("conversation_id", conversationId);
      // project_files.md, §3: файл и связь с задачей создаются в одной транзакции
      if (taskId) body.append("task_id", taskId);
      // Картинка — просто фото: сохранить без чтения
      if (asAttachment) body.append("as_attachment", "1");
      if (material) body.append("material", material);
      if (allowDuplicate) body.append("allow_duplicate", "1");
      body.append("file", file, file.name);
      xhr.send(body);
    });
  })();
  return { promise, abort: () => xhr.abort() };
}
