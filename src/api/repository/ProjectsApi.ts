import { baseApi } from "../baseApi";

// P2 (ТЗ 9.6.2–9.6.4): проекты, участники, приглашения, объекты, журнал.
// Контракт P1 v2 — docs/contracts/projects_p1.md (zapusk#201, f33efe3). Проект один: это расширение файловых
// проектов T146 (те же /projects), поэтому изменения здесь сбрасывают и кэш «Моих файлов» (тег UserFiles/projects).

export type ProjectRole = "owner" | "architect" | "engineer" | "viewer" | "auditor";
export type ProjectScope = "mine" | "member" | "all";

/** Пользователь в проекте: @id (без «@») и имя; почты нет (9.6.1) */
export type UserRef = { id: string; handle: string; name: string | null };

export type Project = {
  id: string;
  title: string;
  description: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: "active" | "archived";
  /** "chat" — служебный «Файлы из чатов»: без участников и объектов; приходит только в scope=all */
  kind?: string | null;
  owner: UserRef;
  my_role: ProjectRole;
  role?: ProjectRole;
  members_count: number;
  objects_count: number;
  files_count?: number;
  /** P4: прогресс задач для шапки карточки */
  tasks?: { total: number; done: number; overdue: number };
  created_at: string;
  updated_at: string;
};

export type ProjectMember = { user: UserRef; role: ProjectRole; added_by: UserRef | null; created_at: string };

/** Приглашение по почте: ждёт принятия 7 дней; полная почта не отдаётся */
export type ProjectInvite = { id: string; email_masked: string; role: ProjectRole; invited_by: UserRef; expires_at: string; created_at: string };

export type ObjectAccess = "view" | "edit";
export type ProjectObject = {
  object_id: string;
  /** P3: "assembly" — сборка проекта (object_id = id сборки, author = added_by = автор сборки) */
  kind: "conversation" | "assembly" | string;
  title: string | null;
  author: UserRef | null;
  added_by: UserRef;
  added_at: string;
  /** edit — owner, architect и engineer работают с объектом; нет поля — сервер не умеет */
  access?: ObjectAccess;
  /** только у сборки */
  parts_count?: number;
  missing_count?: number;
};

/** Объект Лаборатории (диалог), а не сборка: только их можно привязывать к задачам и ставить деталями сборки */
export const isLabObject = (o: Pick<ProjectObject, "kind">) => o.kind !== "assembly";

export type AuditEntry = {
  id: number;
  at: string;
  actor: UserRef | null;
  action: string;
  target_type: "project" | "member" | "invite" | "object" | "task" | "milestone" | "assembly" | "link" | string;
  target_id: string | null;
  details: Record<string, unknown>;
};

export type Page<T> = { items: T[]; next_cursor: string | null };

/** «Мои объекты в проектах» (GET /users/me/project-objects): где лежат мои объекты, member=false — я уже не участник */
export type MyProjectObject = {
  object_id: string;
  title: string | null;
  added_at: string;
  project: { id: string; title: string; status: "active" | "archived" };
  member: boolean;
};

/** P5 (ТЗ 9.6.10): внешняя ссылка на проект. Полный url — только в ответе POST (токен хранится хешем) */
export type ProjectLink = {
  id: string;
  token_prefix: string;
  url: string | null;
  title: string | null;
  show_tasks: boolean;
  show_objects: boolean;
  expires_at: string;
  status: "active" | "expired" | "revoked";
  views_count: number;
  last_viewed_at: string | null;
  created_by: UserRef | null;
  created_at: string;
  revoked_at: string | null;
  revoked_by: UserRef | null;
};
export type LinkFlags = { show_tasks?: boolean; show_objects?: boolean; export_check_confirmed?: boolean };
export type NewLink = { projectId: string; title?: string | null; expires_in_days?: number } & LinkFlags;

export type TaskStatus = "new" | "in_progress" | "review" | "done";
/** Страница по ссылке (GET /public/projects/{token}, без входа): только то, что разрешено показывать наружу */
export type PublicProject = {
  title: string;
  description: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: "active" | "archived";
  owner: { handle: string };
  progress: { total: number; done: number; overdue: number };
  milestones: { title: string; due_on: string | null; status: "open" | "done"; tasks_total: number; tasks_done: number; overdue: boolean }[] | null;
  tasks: { number: number; title: string; status: TaskStatus; due_at: string | null; overdue: boolean; milestone_title: string | null }[] | null;
  objects: { object_id: string; title: string | null; version: number | null; preview: { main: boolean; tna: boolean } }[] | null;
  link_expires_at: string;
};

export type NewProject = { title: string; description?: string | null; starts_on?: string | null; ends_on?: string | null };
export type AssignableRole = Exclude<ProjectRole, "owner">;
export type InviteArgs = { projectId: string; role: AssignableRole } & ({ handle: string; email?: never } | { email: string; handle?: never });
export type InviteResult = { member: ProjectMember; invite?: never; invite_url?: never } | { invite: ProjectInvite; invite_url: string; member?: never };
export type InvitePreview = { project: { id: string; title: string }; role: ProjectRole; invited_by: UserRef; expires_at: string };

const p = (id: string) => `/projects/${encodeURIComponent(id)}`;
const LIST = { type: "Projects" as const, id: "LIST" };
const FILES = { type: "UserFiles" as const, id: "projects" };
const tag = (id: string, part?: string) => ({ type: "Projects" as const, id: part ? `${id}:${part}` : id });
const MY_OBJECTS = { type: "Projects" as const, id: "MY_OBJECTS" };

/** Размер страницы по курсору: у /projects, /objects и /audit бэкенд отдаёт next_cursor, пока есть ещё записи */
export const PAGE = 50;
const cursorPages = {
  initialPageParam: null as string | null,
  getNextPageParam: (last: Page<unknown>) => last.next_cursor ?? undefined,
};
/** Все загруженные страницы одним списком */
export const flatPages = <T,>(data: { pages: Page<T>[] } | undefined): T[] => data?.pages.flatMap((pg) => pg.items) ?? [];

const projectsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Списки проектов по курсору бэкенда (next_cursor). Активные и архивные — отдельными запросами:
     *  архивные идут после всех активных (с пометкой «В архиве»), а по умолчанию API отдаёт только активные */
    listWorkProjects: builder.infiniteQuery<Page<Project>, { scope: ProjectScope; status: "active" | "archived" }, string | null>({
      infiniteQueryOptions: cursorPages,
      query: ({ queryArg, pageParam }) => ({ url: "/projects", params: { ...queryArg, limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } }),
      providesTags: [LIST],
    }),
    getProject: builder.query<Project, string>({
      query: (id) => p(id),
      providesTags: (_r, _e, id) => [tag(id)],
    }),
    createWorkProject: builder.mutation<Project, NewProject>({
      query: (body) => ({ url: "/projects", method: "POST", body }),
      invalidatesTags: [LIST, FILES],
    }),
    updateProject: builder.mutation<Project, { id: string } & Partial<Pick<Project, "title" | "description" | "starts_on" | "ends_on" | "status">>>({
      query: ({ id, ...body }) => ({ url: p(id), method: "PATCH", body }),
      invalidatesTags: (_r, _e, a) => [tag(a.id), tag(a.id, "audit"), LIST, FILES],
    }),
    // Удаление сразу (v2). С файлами T146 без cascade — 409 project_not_empty, поэтому cascade, если файлы есть
    deleteWorkProject: builder.mutation<void, { id: string; cascade?: boolean }>({
      query: ({ id, cascade }) => ({ url: p(id) + (cascade ? "?cascade=files" : ""), method: "DELETE" }),
      invalidatesTags: [LIST, FILES, MY_OBJECTS],
    }),
    transferProject: builder.mutation<Project, { id: string; userId: string }>({
      query: ({ id, userId }) => ({ url: `${p(id)}/transfer`, method: "POST", body: { user_id: userId } }),
      invalidatesTags: (_r, _e, a) => [tag(a.id), tag(a.id, "members"), tag(a.id, "audit"), LIST, FILES],
    }),
    getProjectMembers: builder.query<{ items: ProjectMember[]; invites: ProjectInvite[] }, string>({
      query: (id) => `${p(id)}/members`,
      providesTags: (_r, _e, id) => [tag(id, "members")],
    }),
    inviteProjectMember: builder.mutation<InviteResult, InviteArgs>({
      query: ({ projectId, ...body }) => ({ url: `${p(projectId)}/members`, method: "POST", body }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "members"), tag(a.projectId), tag(a.projectId, "audit")],
    }),
    changeProjectMemberRole: builder.mutation<ProjectMember, { projectId: string; userId: string; role: AssignableRole }>({
      query: ({ projectId, userId, role }) => ({ url: `${p(projectId)}/members/${encodeURIComponent(userId)}`, method: "PATCH", body: { role } }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "members"), tag(a.projectId, "audit")],
    }),
    removeProjectMember: builder.mutation<void, { projectId: string; userId: string }>({
      query: ({ projectId, userId }) => ({ url: `${p(projectId)}/members/${encodeURIComponent(userId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "members"), tag(a.projectId), tag(a.projectId, "audit"), tag(a.projectId, "tasks"), LIST, MY_OBJECTS],
    }),
    revokeProjectInvite: builder.mutation<void, { projectId: string; inviteId: string }>({
      query: ({ projectId, inviteId }) => ({ url: `${p(projectId)}/invites/${encodeURIComponent(inviteId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "members"), tag(a.projectId, "audit")],
    }),
    getProjectInvite: builder.query<InvitePreview, string>({
      query: (token) => `/project-invites/${encodeURIComponent(token)}`,
    }),
    acceptProjectInvite: builder.mutation<Project, string>({
      query: (token) => ({ url: `/project-invites/${encodeURIComponent(token)}/accept`, method: "POST" }),
      invalidatesTags: [LIST, FILES, MY_OBJECTS],
    }),
    getProjectObjects: builder.infiniteQuery<Page<ProjectObject>, string, string | null>({
      infiniteQueryOptions: cursorPages,
      query: ({ queryArg: id, pageParam }) => ({ url: `${p(id)}/objects`, params: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } }),
      providesTags: (_r, _e, id) => [tag(id, "objects")],
    }),
    addProjectObject: builder.mutation<ProjectObject, { projectId: string; objectId: string }>({
      query: ({ projectId, objectId }) => ({ url: `${p(projectId)}/objects`, method: "POST", body: { object_id: objectId } }),
      // объект снова в проекте — его детали в сборках опять ok
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "objects"), tag(a.projectId), tag(a.projectId, "audit"), tag(a.projectId, "assemblies"), LIST, MY_OBJECTS],
    }),
    /** Уровень доступа меняет только автор объекта */
    setProjectObjectAccess: builder.mutation<ProjectObject, { projectId: string; objectId: string; access: ObjectAccess }>({
      query: ({ projectId, objectId, access }) => ({ url: `${p(projectId)}/objects/${encodeURIComponent(objectId)}`, method: "PATCH", body: { access } }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "objects"), tag(a.projectId, "audit"), MY_OBJECTS],
    }),
    removeProjectObject: builder.mutation<void, { projectId: string; objectId: string }>({
      // автор отзывает свой объект всегда: даже не участник и в архиве (v2, f33efe3)
      query: ({ projectId, objectId }) => ({ url: `${p(projectId)}/objects/${encodeURIComponent(objectId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "objects"), tag(a.projectId), tag(a.projectId, "audit"), tag(a.projectId, "tasks"), tag(a.projectId, "assemblies"), LIST, MY_OBJECTS],
    }),
    getMyProjectObjects: builder.query<{ items: MyProjectObject[] }, void>({
      query: () => "/users/me/project-objects",
      providesTags: [MY_OBJECTS],
    }),
    getProjectAudit: builder.infiniteQuery<Page<AuditEntry>, string, string | null>({
      infiniteQueryOptions: cursorPages,
      query: ({ queryArg: id, pageParam }) => ({ url: `${p(id)}/audit`, params: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } }),
      providesTags: (_r, _e, id) => [tag(id, "audit")],
    }),
    // P5: внешние ссылки (links_manage: owner, architect). Включить объекты — только owner с export_check_confirmed
    getProjectLinks: builder.query<{ items: ProjectLink[] }, string>({
      query: (id) => `${p(id)}/links`,
      providesTags: (_r, _e, id) => [tag(id, "links")],
    }),
    createProjectLink: builder.mutation<ProjectLink, NewLink>({
      query: ({ projectId, ...body }) => ({ url: `${p(projectId)}/links`, method: "POST", body }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "links"), tag(a.projectId, "audit")],
    }),
    updateProjectLink: builder.mutation<ProjectLink, { projectId: string; linkId: string; title?: string | null } & LinkFlags>({
      query: ({ projectId, linkId, ...body }) => ({ url: `${p(projectId)}/links/${encodeURIComponent(linkId)}`, method: "PATCH", body }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "links"), tag(a.projectId, "audit")],
    }),
    revokeProjectLink: builder.mutation<void, { projectId: string; linkId: string }>({
      query: ({ projectId, linkId }) => ({ url: `${p(projectId)}/links/${encodeURIComponent(linkId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, a) => [tag(a.projectId, "links"), tag(a.projectId, "audit")],
    }),
    getPublicProject: builder.query<PublicProject, string>({
      query: (token) => `/public/projects/${encodeURIComponent(token)}`,
      keepUnusedDataFor: 0,
    }),
    /** @id в профиле: сменить можно один раз, старый 90 дней перенаправляет на новый */
    changeMyHandle: builder.mutation<{ handle: string; previous: string; redirect_until: string; handle_change_available: boolean }, string>({
      query: (handle) => ({ url: "/users/me/handle", method: "PATCH", body: { handle } }),
      invalidatesTags: ["Me"],
    }),
  }),
});

export const {
  useListWorkProjectsInfiniteQuery, useGetProjectQuery, useCreateWorkProjectMutation, useUpdateProjectMutation, useDeleteWorkProjectMutation, useTransferProjectMutation,
  useGetProjectMembersQuery, useInviteProjectMemberMutation, useChangeProjectMemberRoleMutation, useRemoveProjectMemberMutation, useRevokeProjectInviteMutation,
  useGetProjectInviteQuery, useAcceptProjectInviteMutation,
  useGetProjectObjectsInfiniteQuery, useAddProjectObjectMutation, useSetProjectObjectAccessMutation, useRemoveProjectObjectMutation, useGetMyProjectObjectsQuery, useGetProjectAuditInfiniteQuery, useChangeMyHandleMutation,
  useGetProjectLinksQuery, useCreateProjectLinkMutation, useUpdateProjectLinkMutation, useRevokeProjectLinkMutation, useGetPublicProjectQuery,
} = projectsApi;
