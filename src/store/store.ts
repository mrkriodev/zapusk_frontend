import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import { baseApi } from "../api/baseApi";
import { subscribeLang } from "../i18n/i18n";

export const store = configureStore({
  reducer: {
    [baseApi.reducerPath]: baseApi.reducer,
  },

  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
});

// T170: события фокуса и сети для refetchOnFocus/refetchOnReconnect (включены только там, где заданы в запросе)
setupListeners(store.dispatch);

// T191: /capabilities, диалог, версии CAD и задачи сервер отдаёт на языке ?lang (подписи, единицы, названия проверок).
// Ключ кэша — без языка (на него завязаны updateQueryData), поэтому при смене языка просто перезапрашиваем.
subscribeLang(() => { store.dispatch(baseApi.util.invalidateTags(["Capabilities", "Conversations", "Cad", "Jobs"])); });

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;