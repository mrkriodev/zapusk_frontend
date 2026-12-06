import { baseApi } from '../baseApi';
import type { RagAskRequest, RagAskResponse } from '../../types/apiTypes/RagTypes';

/** Таймаут RAG на бэкенде, секунды: генерация с поиском по базе реально идёт до ~160 с */
export const RAG_BACKEND_TIMEOUT_S = 180;
/** Запас сверх бэкенда, чтобы фронт не обрывал ответ, который бэк ещё успевает отдать */
const RAG_TIMEOUT_MARGIN_S = 20;
/** Единственное место, где задаётся ожидание ответа RAG на фронте (200 с) */
export const RAG_TIMEOUT_MS = (RAG_BACKEND_TIMEOUT_S + RAG_TIMEOUT_MARGIN_S) * 1000;
/** Через сколько секунд ожидания предупредить, что модель думает долго */
export const RAG_SLOW_NOTICE_S = 25;

export const ragApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    askRag: builder.mutation<RagAskResponse, RagAskRequest>({
      query: ({ query, domain, file_ids }) => ({
        url: '/rag/ask',
        method: 'POST',
        // T184: file_ids — поиск по приложенным файлам; без них запрос прежний
        body: { query, ...(domain && domain !== 'all' ? { domain } : {}), ...(file_ids?.length ? { file_ids } : {}) },
        timeout: RAG_TIMEOUT_MS,
      }),
    }),
  }),
});

export const { useAskRagMutation } = ragApi;
