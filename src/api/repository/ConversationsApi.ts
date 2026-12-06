import type { PaginationParams } from "../../types/apiTypes/ApiTypes";
import type {
    Conversation,
    ConversationDetail,
    ConversationsResponse,
    CreateConversationRequest
} from "../../types/apiTypes/ConversationTypes";
import type { JobAccepted } from "../../types/apiTypes/JobTypes";
import type {
    SendMessageArgs,
} from "../../types/apiTypes/MessageTypes";
import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";
import type { DialogChatArgs, DialogChatOut, DialogProgressOut } from "../../types/apiTypes/DialogTypes";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";

// T151-7: диалог на бэкенде ждёт свободный слот LLM до LLM_DIALOG_WAIT_S = 200 с (api/llm_gate.py),
// первый ответ после простоя идёт дольше 90 с — прежний таймаут фронта обрывал его («Не удалось получить ответ»).
/** Ожидание слота LLM на бэкенде для диалога, секунды */
export const DIALOG_BACKEND_WAIT_S = 200;
/** Ожидание ответа /chat на фронте: бэкенд + запас (220 с) */
export const CHAT_TIMEOUT_MS = (DIALOG_BACKEND_WAIT_S + 20) * 1000;
/** Через сколько секунд ожидания сказать, что ответ готовится дольше обычного */
export const CHAT_SLOW_NOTICE_S = 20;
/** Паузы перед автоповторами */
const CHAT_RETRY_DELAYS_MS = [2_000, 5_000];

const GATEWAY = [502, 503, 504];
/** Кнопка «Повторить» в ленте: пользователь сам решает повторить (тот же request_id — готовый ход вернётся из сохранённого) */
export const canRetryChat = (error: FetchBaseQueryError) =>
    (typeof error.status === "number" && GATEWAY.includes(error.status))
    || error.status === "FETCH_ERROR" || error.status === "TIMEOUT_ERROR"
    || (error.status === "PARSING_ERROR" && GATEWAY.includes(error.originalStatus));

/**
 * Автоповтор — только когда модель точно не вызывалась, иначе повтор запустит второй вызов LLM:
 * бэкенд воспроизводит по request_id лишь уже сохранённый ход (replayed_turn), а не идущий.
 *  - 503 {code: "llm_busy"} — llm_gate не дал слот, до модели запрос не дошёл;
 *  - HTML 502/503 от nginx — API недоступен (рестарт), запрос не принят.
 * Не повторяем: 502 из API (InvalidDecision — модель уже ответила, ход не сохранён), 503 DialogueUnavailable,
 * 504 и свой таймаут (ход может ещё считаться), FETCH_ERROR (неизвестно, дошёл ли запрос).
 */
export const canAutoRetryChat = (error: FetchBaseQueryError) => error.status === "PARSING_ERROR"
    ? error.originalStatus === 502 || error.originalStatus === 503
    : error.status === 503 && (error.data as { detail?: { code?: unknown } } | undefined)?.detail?.code === "llm_busy";

/** 504 или свой таймаут: ответ мог остаться в работе на сервере. Повтор до сохранения хода — второй вызов LLM */
export const isChatStillRunning = (error: FetchBaseQueryError) =>
    error.status === 504 || error.status === "TIMEOUT_ERROR"
    || (error.status === "PARSING_ERROR" && error.originalStatus === 504);

export const conversationApi = baseApi.injectEndpoints({
    endpoints: (builder) => ({

        getConversations: builder.query<ConversationsResponse, PaginationParams | void>({
            query: (args) => {

                const {limit = 50, offset = 0} = args ?? {}

                return {
                    url: "/conversations",
                    params: {
                        limit,
                        offset
                    },
                }
            },
            providesTags: ["Conversations"]
        }),

        getConservationById: builder.query<ConversationDetail, string>({
            // T191: current_cad.generation_report (checks[].title, unit_label) и draft.summary — на языке ?lang
            query: (conservationId) => ({ url: `/conversations/${conservationId}`, params: { lang: getLang() } }),
            providesTags: (_result, _error, conversationId) => [
                { type: "Conversations", id: conversationId },
                { type: "Messages", id: conversationId },
                { type: "Cad", id: conversationId },
            ]
        }),

        // T186: этап ответа ИИ для индикатора ожидания; промах воркера — {stage: "working"}
        getChatProgress: builder.query<DialogProgressOut, { conversationId: string; requestId: string }>({
            query: ({ conversationId, requestId }) => `/conversations/${conversationId}/chat/${requestId}/progress`,
            keepUnusedDataFor: 0,
        }),

        createConversation: builder.mutation<Conversation, CreateConversationRequest>({
            query: (body: {title: string | null}) => ({
                url: "/conversations",
                method: "POST",
                body,
            }),
            invalidatesTags: ["Conversations"]
        }),

        deleteConversation: builder.mutation<void, string>({
            query: (conversationId: string ) => ({
                url: `/conversations/${conversationId}`,
                method: "DELETE",
            }),
            invalidatesTags: ["Conversations"]
        }),

        sendMessage: builder.mutation<JobAccepted, SendMessageArgs>({
            query: ({conversationId, text} : {conversationId: string, text: string}) => ({
                url: `/conversations/${conversationId}/messages`,
                method: "POST",
                body: { text }
            }),
            invalidatesTags: (_result, _error, args) => [
                { type: "Conversations", id: args.conversationId },
                { type: "Messages", id: args.conversationId },
                { type: "Jobs", id: args.conversationId },
            ]
        }),

        chat: builder.mutation<DialogChatOut, DialogChatArgs>({
            async queryFn({ conversationId, request, retryOnce = true }, _api, _extra, fetchWithBQ) {
                const args = {
                    url: `/conversations/${conversationId}/chat`,
                    method: "POST",
                    body: request,
                    timeout: CHAT_TIMEOUT_MS,
                };
                let result = await fetchWithBQ(args);
                for (const delay of retryOnce ? CHAT_RETRY_DELAYS_MS : []) {
                    if (!result.error || !canAutoRetryChat(result.error)) break;
                    // llm_busy: пауза не короче retry_after_s сервера (LLM_RETRY_AFTER_S, 30 с)
                    const after = (result.error.data as { detail?: { retry_after_s?: number } } | undefined)?.detail?.retry_after_s;
                    await new Promise((resolve) => setTimeout(resolve, Math.max(delay, (after ?? 0) * 1000)));
                    result = await fetchWithBQ(args);
                }
                if (result.error) return { error: result.error };
                return { data: result.data as DialogChatOut };
            },
            async onQueryStarted({ conversationId }, { dispatch, queryFulfilled }) {
                try {
                    const { data } = await queryFulfilled;
                    dispatch(conversationApi.util.updateQueryData("getConservationById", conversationId, (draft) => {
                        const additions = [data.user_message, data.assistant_message];
                        for (const message of additions) {
                            const index = draft.messages.findIndex((item) => item.id === message.id);
                            if (index < 0) draft.messages.push(message);
                            else draft.messages[index] = message;
                        }
                        draft.dialog_state = { draft: data.draft, generation: data.generation };
                    }));
                } catch {
                    // Preserve a failed turn for an idempotent retry by the caller.
                }
            },
            invalidatesTags: (result, _error, args) => result ? [
                { type: "Conversations", id: args.conversationId },
                { type: "Messages", id: args.conversationId },
            ] : [],
        }),
    })
})

export const {
    useGetConversationsQuery,
    useGetConservationByIdQuery,
    useCreateConversationMutation,
    useDeleteConversationMutation,
    useSendMessageMutation,
    useChatMutation,
    useLazyGetConservationByIdQuery,
    useGetChatProgressQuery
} = conversationApi
