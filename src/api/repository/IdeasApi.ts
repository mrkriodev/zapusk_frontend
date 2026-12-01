import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";
import type { Idea, IdeasResponse, SubmitIdeaArgs } from "../../types/apiTypes/IdeaTypes";

// POST /ideas — отправить идею, GET /ideas — идеи пользователя (ТЗ 12.7).
// Как и остальные ручки, путь без /v1: префикс входит в VITE_API_URL (на бою его добавляет прокси /api).
export const ideasApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyIdeas: builder.query<IdeasResponse, void>({
      query: () => ({ url: "/ideas", params: { limit: 100, offset: 0 } }),
      providesTags: ["Ideas"],
    }),

    submitIdea: builder.mutation<Idea, SubmitIdeaArgs>({
      query: ({ attachment, page_context, ...fields }) => {
        const body = new FormData();
        body.append("title", fields.title);
        body.append("description", fields.description);
        body.append("section", fields.section);
        body.append("type", fields.type);
        body.append("contact_allowed", String(fields.contact_allowed));
        // Язык интерфейса — на нём автору придут уведомления по идее
        body.append("lang", getLang());
        if (page_context) body.append("page_context", JSON.stringify(page_context));
        if (attachment) body.append("attachment", attachment);
        return { url: "/ideas", method: "POST", body };
      },
      invalidatesTags: ["Ideas"],
    }),
  }),
});

export const { useGetMyIdeasQuery, useSubmitIdeaMutation } = ideasApi;
