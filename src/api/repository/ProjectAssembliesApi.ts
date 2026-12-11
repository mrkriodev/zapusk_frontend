import { baseApi } from "../baseApi";
import { PAGE, type Page, type UserRef } from "./ProjectsApi";

// P3 «Сборки» (ТЗ 9.6.4, контракт docs/contracts/projects_p1.md, раздел P3; zapusk#205).
// Сборка — объект проекта: ссылки на диалоги проекта, положение (матрица 4×4 по строкам, мм) и количество.
// Право — ключ assemble (owner, architect, engineer); итоговое право на сборку присылает сервер (can_edit).

/** Матрица 4×4 по строкам, мм: поворот 3×3 + смещение в [3, 7, 11], последняя строка 0 0 0 1 */
export type Transform = number[];

export type AssemblyPart = {
  part_id: string;
  /** после удаления диалога — null */
  object_id: string | null;
  /** версия CAD; null — последняя */
  version: number | null;
  /** у missing — null: после отзыва согласия название не раскрывается */
  title: string | null;
  transform: Transform;
  quantity: number;
  status: "ok" | "missing";
  missing_reason: "removed" | "deleted" | null;
};

export type Assembly = {
  id: string;
  title: string;
  description: string | null;
  /** в списке сборок не приходит */
  parts?: AssemblyPart[];
  parts_count: number;
  missing_count: number;
  revision: number;
  created_by: UserRef | null;
  created_at: string;
  updated_at: string;
  can_edit: boolean;
};

export type PartIn = { part_id?: string; object_id: string; version?: number | null; transform?: Transform; quantity?: number };
export type AssemblyIn = { title: string; description?: string | null; parts?: PartIn[] };
export type AssemblyPatch = { revision: number; title?: string; description?: string | null; parts?: PartIn[] };

export type PreviewPart = {
  part_id: string;
  status: "ok" | "missing" | "no_cad";
  version: number | null;
  /** /v1/conversations/{object_id}/cad/{version}/preview-mesh */
  mesh_url: string | null;
  transform: Transform;
  quantity: number;
};
export type AssemblyPreview = { assembly_id: string; revision: number; parts: PreviewPart[]; triangles: number | null };

const p = (id: string) => `/projects/${encodeURIComponent(id)}`;
const a = (projectId: string, id: string) => `${p(projectId)}/assemblies/${encodeURIComponent(id)}`;
const tag = (id: string, part?: string) => ({ type: "Projects" as const, id: part ? `${id}:${part}` : id });
const LIST = { type: "Projects" as const, id: "LIST" };
/** сборка — объект проекта: меняет список объектов, objects_count в карточке и списках, журнал */
const touched = (projectId: string) => [tag(projectId, "assemblies"), tag(projectId, "objects"), tag(projectId), tag(projectId, "audit"), LIST];

export const projectAssembliesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listAssemblies: builder.infiniteQuery<Page<Assembly>, string, string | null>({
      infiniteQueryOptions: { initialPageParam: null, getNextPageParam: (last) => last.next_cursor ?? undefined },
      query: ({ queryArg: id, pageParam }) => ({ url: `${p(id)}/assemblies`, params: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } }),
      providesTags: (_r, _e, id) => [tag(id, "assemblies")],
    }),
    getAssembly: builder.query<Assembly, { projectId: string; assemblyId: string }>({
      query: ({ projectId, assemblyId }) => a(projectId, assemblyId),
      // состав зависит от объектов проекта (missing): исключение объекта сбрасывает и сборки
      providesTags: (_r, _e, q) => [tag(q.projectId, "assemblies"), tag(q.projectId, `assembly:${q.assemblyId}`)],
    }),
    getAssemblyPreview: builder.query<AssemblyPreview, { projectId: string; assemblyId: string }>({
      query: ({ projectId, assemblyId }) => `${a(projectId, assemblyId)}/preview`,
      providesTags: (_r, _e, q) => [tag(q.projectId, "assemblies"), tag(q.projectId, `assembly:${q.assemblyId}`)],
    }),
    createAssembly: builder.mutation<Assembly, { projectId: string } & AssemblyIn>({
      query: ({ projectId, ...body }) => ({ url: `${p(projectId)}/assemblies`, method: "POST", body }),
      invalidatesTags: (_r, e, q) => (e ? [] : touched(q.projectId)),
    }),
    updateAssembly: builder.mutation<Assembly, { projectId: string; assemblyId: string } & AssemblyPatch>({
      query: ({ projectId, assemblyId, ...body }) => ({ url: a(projectId, assemblyId), method: "PATCH", body }),
      invalidatesTags: (_r, e, q) => (e ? [] : touched(q.projectId)),
    }),
    deleteAssembly: builder.mutation<void, { projectId: string; assemblyId: string }>({
      query: ({ projectId, assemblyId }) => ({ url: a(projectId, assemblyId), method: "DELETE" }),
      invalidatesTags: (_r, e, q) => (e ? [] : touched(q.projectId)),
    }),
  }),
});

export const {
  useListAssembliesInfiniteQuery, useGetAssemblyQuery, useGetAssemblyPreviewQuery,
  useCreateAssemblyMutation, useUpdateAssemblyMutation, useDeleteAssemblyMutation,
} = projectAssembliesApi;
