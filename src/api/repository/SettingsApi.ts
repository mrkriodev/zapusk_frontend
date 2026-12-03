import { baseApi } from "../baseApi";
import type { UserSettings } from "../../types/apiTypes/DialogTypes";

// Настройки пользователя: «Не спрашивать» для карточки «Как я понял» (T80), GET/PATCH /settings {skip_confirm_card}.
// Подключается только из ленивого чанка карточки, в главный чанк не попадает.
export const settingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSettings: builder.query<UserSettings, void>({
      query: () => "/settings",
      providesTags: ["Settings"],
    }),
    updateSettings: builder.mutation<UserSettings, Partial<UserSettings>>({
      query: (body) => ({ url: "/settings", method: "PATCH", body }),
      async onQueryStarted(patch, { dispatch, queryFulfilled }) {
        const optimistic = dispatch(settingsApi.util.updateQueryData("getSettings", undefined, (draft) => { Object.assign(draft, patch); }));
        try {
          const { data } = await queryFulfilled;
          dispatch(settingsApi.util.updateQueryData("getSettings", undefined, (draft) => { Object.assign(draft, data); }));
        } catch {
          optimistic.undo();
        }
      },
    }),
  }),
});

export const { useGetSettingsQuery, useUpdateSettingsMutation } = settingsApi;
