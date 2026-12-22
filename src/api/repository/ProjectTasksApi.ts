import { baseApi } from "../baseApi";
import { PAGE, type Page, type UserRef } from "./ProjectsApi";

// P4 «Задачи и этапы» (ТЗ 9.6.5, контракт docs/contracts/projects_p1.md, раздел P4; zapusk#204).
// Права — ключи tasks и milestones; итоговые права на задачу присылает сервер (can_edit, can_delete).

export type TaskStatus = "new" | "in_progress" | "review" | "done";
export const TASK_STATUSES: TaskStatus[] = ["new", "in_progress", "review", "done"];

export type Assignee = { type: "user"; user: UserRef } | { type: "assistant" } | null;

export type Milestone = {
  id: string;
  title: string;
  description: string | null;
  /** срок этапа — дата YYYY-MM-DD; просрочен с начала следующих суток по Москве (флаг считает сервер) */
  due_on: string | null;
  position: number;
  status: "open" | "done";
  tasks_total: number;
  tasks_done: number;
  overdue: boolean;
  created_by: UserRef | null;
  created_at: string;
  updated_at: string;
};

export type Task = {
  id: string;
  number: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  assignee: Assignee;
  /** момент в UTC (…Z); показываем в поясе пользователя */
  due_at: string | null;
  overdue: boolean;
  milestone: { id: string; title: string } | null;
  objects: { object_id: string; title: string | null }[];
  created_by: UserRef | null;
  created_at: string;
  updated_at: string;
  done_at: string | null;
  can_edit: boolean;
  can_delete: boolean;
  /** Файлов в задаче (project_files.md): есть только у сервера с features.project_task_files */
  files_count?: number;
};

/** Фильтры списка: status — через запятую; assignee = me | none | assistant | handle */
export type TaskFilters = { status?: string; assignee?: string; milestone_id?: string; object_id?: string; overdue?: boolean };

export type AssigneeIn = { handle: string } | null;
export type TaskIn = { title: string; description?: string | null; assignee?: AssigneeIn; due_at?: string | null; milestone_id?: string | null; object_ids?: string[] };
export type TaskPatch = Partial<Omit<TaskIn, "title">> & { title?: string; status?: TaskStatus };
export type MilestoneIn = { title: string; description?: string | null; due_on?: string | null; position?: number };
export type MilestonePatch = Partial<MilestoneIn> & { status?: "open" | "done" };

const p = (id: string) => `/projects/${encodeURIComponent(id)}`;
const tag = (id: string, part?: string) => ({ type: "Projects" as const, id: part ? `${id}:${part}` : id });
const LIST = { type: "Projects" as const, id: "LIST" };
/** задачи меняют прогресс этапов, сводку в шапке (project.tasks), списки проектов и журнал */
const touched = (projectId: string) => [tag(projectId, "tasks"), tag(projectId, "milestones"), tag(projectId), tag(projectId, "audit"), LIST];

export const projectTasksApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMilestones: builder.query<{ items: Milestone[] }, string>({
      query: (id) => `${p(id)}/milestones`,
      providesTags: (_r, _e, id) => [tag(id, "milestones")],
    }),
    createMilestone: builder.mutation<Milestone, { projectId: string } & MilestoneIn>({
      query: ({ projectId, ...body }) => ({ url: `${p(projectId)}/milestones`, method: "POST", body }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "milestones"), tag(a.projectId, "audit")],
    }),
    updateMilestone: builder.mutation<Milestone, { projectId: string; id: string } & MilestonePatch>({
      query: ({ projectId, id, ...body }) => ({ url: `${p(projectId)}/milestones/${encodeURIComponent(id)}`, method: "PATCH", body }),
      // название этапа есть в карточках задач
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "milestones"), tag(a.projectId, "tasks"), tag(a.projectId, "audit")],
    }),
    deleteMilestone: builder.mutation<void, { projectId: string; id: string }>({
      query: ({ projectId, id }) => ({ url: `${p(projectId)}/milestones/${encodeURIComponent(id)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "milestones"), tag(a.projectId, "tasks"), tag(a.projectId, "audit")],
    }),
    listTasks: builder.infiniteQuery<Page<Task>, { projectId: string; filters: TaskFilters }, string | null>({
      infiniteQueryOptions: { initialPageParam: null, getNextPageParam: (last) => last.next_cursor ?? undefined },
      query: ({ queryArg: { projectId, filters }, pageParam }) => {
        const params: Record<string, string | number> = { limit: PAGE };
        for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "" && v !== false) params[k] = String(v);
        if (pageParam) params.cursor = pageParam;
        return { url: `${p(projectId)}/tasks`, params };
      },
      providesTags: (_r, _e, a) => [tag(a.projectId, "tasks")],
    }),
    getTask: builder.query<Task, { projectId: string; taskId: string }>({
      query: ({ projectId, taskId }) => `${p(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      providesTags: (_r, _e, a) => [tag(a.projectId, "tasks")],
    }),
    createTask: builder.mutation<Task, { projectId: string } & TaskIn>({
      query: ({ projectId, ...body }) => ({ url: `${p(projectId)}/tasks`, method: "POST", body }),
      invalidatesTags: (_r, _e, a) => touched(a.projectId),
    }),
    updateTask: builder.mutation<Task, { projectId: string; taskId: string } & TaskPatch>({
      query: ({ projectId, taskId, ...body }) => ({ url: `${p(projectId)}/tasks/${encodeURIComponent(taskId)}`, method: "PATCH", body }),
      invalidatesTags: (_r, _e, a) => touched(a.projectId),
    }),
    deleteTask: builder.mutation<void, { projectId: string; taskId: string }>({
      query: ({ projectId, taskId }) => ({ url: `${p(projectId)}/tasks/${encodeURIComponent(taskId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => touched(a.projectId),
    }),
  }),
});

export const {
  useGetMilestonesQuery, useCreateMilestoneMutation, useUpdateMilestoneMutation, useDeleteMilestoneMutation,
  useListTasksInfiniteQuery, useGetTaskQuery, useCreateTaskMutation, useUpdateTaskMutation, useDeleteTaskMutation,
} = projectTasksApi;
