import { baseApi } from "../baseApi";
import type { TaskFile, TaskFileList } from "../../types/apiTypes/UserFilesTypes";

// Файлы задач проекта (zapusk docs/contracts/project_files.md, §3). Отдельный модуль: его подключает только карточка
// задачи (свой чанк), основной чанк не растёт.
const taskFilesUrl = (projectId: string, taskId: string) => `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/files`;
/** Связь «задача — файл» меняет список файлов задачи, «в каких задачах» у файлов проекта и files_count у задач */
const taskFilesTouched = (projectId: string, taskId: string) => [
  { type: "UserFiles" as const, id: `task-files-${taskId}` }, { type: "UserFiles" as const, id: "list" },
  { type: "Projects" as const, id: `${projectId}:tasks` }, { type: "Projects" as const, id: `${projectId}:audit` },
];

export const taskFilesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** can_upload и can_attach — на уровне списка, can_detach и can_delete — у файла */
    getTaskFiles: builder.query<TaskFileList, { projectId: string; taskId: string }>({
      query: ({ projectId, taskId }) => taskFilesUrl(projectId, taskId),
      providesTags: (_r, _e, a) => [{ type: "UserFiles", id: "task-files" }, { type: "UserFiles", id: `task-files-${a.taskId}` }],
    }),
    /** Прикрепить уже загруженный в проект файл; повторно — 200 и тот же TaskFile */
    attachTaskFile: builder.mutation<TaskFile, { projectId: string; taskId: string; fileId: string }>({
      query: ({ projectId, taskId, fileId }) => ({ url: taskFilesUrl(projectId, taskId), method: "POST", body: { file_id: fileId } }),
      invalidatesTags: (_r, error, a) => (error ? [] : taskFilesTouched(a.projectId, a.taskId)),
    }),
    /** Убрать из задачи: файл остаётся в проекте */
    detachTaskFile: builder.mutation<void, { projectId: string; taskId: string; fileId: string }>({
      query: ({ projectId, taskId, fileId }) => ({ url: `${taskFilesUrl(projectId, taskId)}/${encodeURIComponent(fileId)}`, method: "DELETE" }),
      invalidatesTags: (_r, error, a) => (error ? [] : taskFilesTouched(a.projectId, a.taskId)),
    }),
  }),
});

export const { useGetTaskFilesQuery, useAttachTaskFileMutation, useDetachTaskFileMutation } = taskFilesApi;
