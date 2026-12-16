import type { ApplyDesignVariantArgs, ApplyDesignVariantOut, DesignVariants, DesignVariantsArgs } from "../../types/apiTypes/DesignVariantsTypes";
import { baseApi } from "../baseApi";
import { conversationApi } from "./ConversationsApi";

/** B2 / T84 (zapusk #249): «Показать варианты» под карточкой «Как я понял». Только автор; флаг
 *  LAB_DESIGN_VARIANTS выключен — обе ручки 404. GET запускает расчёт (1–3 с), поэтому только по кнопке. */
export const designVariantsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** status=pending — расчёт идёт дольше 8 с: повторить через 1–2 с (attempt — новый ключ кэша для повтора). */
    getDesignVariants: builder.query<DesignVariants, DesignVariantsArgs>({
      // lang — язык change_display (zapusk #273); в ключе кэша, чтобы смена языка не отдавала старые подписи
      query: ({ conversationId, draftRevision, lang }) => ({
        url: `/conversations/${conversationId}/design-variants`,
        params: { ...(draftRevision != null ? { draft_revision: draftRevision } : {}), ...(lang ? { lang } : {}) },
      }),
      keepUnusedDataFor: 30,
    }),
    /** Патч варианта → черновик (ревизия +1, origin=variant), в чат — сообщение «Выбран вариант…». */
    applyDesignVariant: builder.mutation<ApplyDesignVariantOut, ApplyDesignVariantArgs>({
      query: ({ conversationId, key, draftRevision }) => ({
        url: `/conversations/${conversationId}/design-variants/${encodeURIComponent(key)}/apply`,
        method: "POST",
        body: { draft_revision: draftRevision },
      }),
      async onQueryStarted({ conversationId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(conversationApi.util.updateQueryData("getConservationById", conversationId, (draft) => {
            if (draft.dialog_state) draft.dialog_state.draft = data.draft;
            else draft.dialog_state = { draft: data.draft, generation: data.generation ?? {} };
          }));
        } catch { /* ошибку показывает компонент */ }
      },
      // Новое сообщение «Выбран вариант…» — в истории диалога
      invalidatesTags: (_r, error, { conversationId }) => (error ? [] : [{ type: "Messages", id: conversationId }]),
    }),
  }),
});

export const { useLazyGetDesignVariantsQuery, useApplyDesignVariantMutation } = designVariantsApi;
