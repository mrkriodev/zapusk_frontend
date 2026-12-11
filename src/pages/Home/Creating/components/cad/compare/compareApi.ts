import { API_BASE_URL, baseApi } from "../../../../../../api/baseApi";
import { authHeaders } from "../../../../../../api/authHeaders";
import { previewMeshPath } from "../../../../../../studio/access";
import type { CadCompare, CadState } from "../../../../../../types/apiTypes/CadTypes";

type VersionArgs = { conversationId: string; version: number };
type SelectArgs = VersionArgs & { variantId: string };

const base = ({ conversationId, version }: VersionArgs) => `/conversations/${encodeURIComponent(conversationId)}/cad/${version}/variants`;

// T175: сравнение CadQuery и PicoGK — эндпоинты подключаются из ленивого чанка карточки, главный чанк не растёт
export const compareApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCadVariants: builder.query<CadCompare, VersionArgs>({
      query: base,
      // T224: и тег диалога — по завершении CAD-задачи (invalidate { Cad, conversationId }) варианты перечитываются сразу
      providesTags: (_r, _e, args) => [{ type: "Cad", id: `${args.conversationId}:${args.version}:variants` }, { type: "Cad", id: args.conversationId }],
    }),
    selectCadVariant: builder.mutation<{ cad?: CadState; version?: number; selected_variant_id?: string }, SelectArgs>({
      query: (args) => ({ url: `${base(args)}/${encodeURIComponent(args.variantId)}/select`, method: "POST" }),
      invalidatesTags: (_r, _e, args) => [
        { type: "Cad", id: args.conversationId },
        { type: "Cad", id: `${args.conversationId}:${args.version}:variants` },
        { type: "Conversations", id: args.conversationId },
      ],
    }),
  }),
});

export const { useGetCadVariantsQuery, useSelectCadVariantMutation } = compareApi;

const files = new Map<string, Promise<ArrayBuffer>>();

/** version_mesh — облегчённая сетка версии meshVersion (выбранный PicoGK, если у варианта ссылки уже нет) */
export type MeshFormat = "stl" | "preview_mesh" | "version_mesh";
type FileArgs = SelectArgs & { format: MeshFormat; meshVersion?: number };

/** Сетка варианта для превью и «Просмотр 3D» (один запрос на файл, держим последние 4). Полный STL PicoGK не качаем. */
export function fetchVariantStl(args: FileArgs): Promise<ArrayBuffer> {
  const path = args.format === "version_mesh" ? previewMeshPath(args.conversationId, args.meshVersion ?? args.version)
    : `${base(args)}/${encodeURIComponent(args.variantId)}/download?format=${args.format}`;
  const hit = files.get(path);
  if (hit) return hit;
  const request = (async () => {
    const response = await fetch(API_BASE_URL + path, { headers: await authHeaders() });
    if (!response.ok) throw new Error(`STL ${response.status}`);
    return response.arrayBuffer();
  })();
  request.catch(() => files.delete(path));
  files.set(path, request);
  while (files.size > 4) files.delete(files.keys().next().value as string);
  return request;
}

const thumbs = new Map<string, Promise<string>>();

/** Миниатюра варианта в текущей теме */
export function variantThumbnail(args: FileArgs): Promise<string> {
  const theme = document.documentElement.dataset.theme === "dark" ? "d" : "l";
  const key = `${args.conversationId}:${args.version}:${args.variantId}:${args.format}:${theme}`;
  let job = thumbs.get(key);
  if (!job) {
    job = (async () => {
      const [data, { renderThumbnail }] = await Promise.all([fetchVariantStl(args), import("../../../../../../viewer/stlScene")]);
      return URL.createObjectURL(await renderThumbnail(data, 480, 300));
    })();
    job.catch(() => thumbs.delete(key));
    thumbs.set(key, job);
  }
  return job;
}
