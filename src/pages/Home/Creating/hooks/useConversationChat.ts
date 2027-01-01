import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { skipToken } from '@reduxjs/toolkit/query';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import {
  canRetryChat, isChatStillRunning, conversationApi, useChatMutation, useGetConservationByIdQuery, useLazyGetConservationByIdQuery,
} from '../../../../api/repository/ConversationsApi';
import type { DialogChatOut, DialogChatRequest, DialogDraft, KnowledgeSource } from '../../../../types/apiTypes/DialogTypes';
import { KNOWLEDGE_RETRY } from '../../../../types/apiTypes/DialogTypes';
import type { Message } from '../../../../types/apiTypes/MessageTypes';
import type { AppDispatch } from '../../../../store/store';
import { createUUID } from '../../../../utils/uuid';
import { reachGoalOnce } from '../../../../analytics/metrika';
import { t } from "../../../../i18n/i18n";
import { gateFromError, type Gate } from '../../../../access/gate';
import { useGetCapabilitiesQuery } from '../../../../api/repository/FemApi';
import { creditsErrorText } from '../../../../credits/creditsUi';
import type { CapabilityFeatures } from '../../../../types/apiTypes/CapabilityTypes';

interface Turn {
  conversationId: string;
  request: Readonly<DialogChatRequest>;
  confirmation: boolean;
  visit: symbol;
  createdAt: string;
}
/** running — ход мог остаться в работе (504, таймаут); before — история до отправки */
interface FailedTurn { turn: Turn; message: string; retryable: boolean; gate?: Gate | null; running?: { before?: Message[] } }
interface Prompt {
  conversationId: string;
  draft: DialogDraft;
  notice?: string;
  requestId?: string;
}
function errorMessage(error: unknown, features?: CapabilityFeatures | null) {
  // Кредиты (credits_ledger.md 5.4): 402 credits_insufficient — только при features.credits_enforced, 503 credits_unavailable
  const credits = creditsErrorText(error, features);
  if (credits) return credits;
  if (error && typeof error === 'object' && 'data' in error) {
    const data = error.data;
    if (data && typeof data === 'object' && 'detail' in data) {
      if (typeof data.detail === 'string') return data.detail;
      if (data.detail && typeof data.detail === 'object' && 'message' in data.detail && typeof data.detail.message === 'string') return data.detail.message;
    }
  }
  if (error && typeof error === 'object' && 'status' in error && isChatStillRunning(error as FetchBaseQueryError)) {
    return t('Ответ ещё готовится. Через минуту нажмите «Повторить».');
  }
  return t('Не удалось получить ответ. Повтор запроса сохранит исходные данные.');
}
function staleDraft(error: unknown): DialogDraft | null {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409 || !('data' in error)) return null;
  const data = error.data as { detail?: { code?: string; draft?: DialogDraft } };
  const draft = data?.detail?.draft;
  return data?.detail?.code === 'stale_draft' && draft && typeof draft.revision === 'number'
    && draft.params && Array.isArray(draft.missing_inputs) ? draft : null;
}

export function useConversationChat(conversationId: string | null, onCadJob: (id: string, conversationId: string) => void) {
  const dispatch = useDispatch<AppDispatch>();
  const [sendChat, chat] = useChatMutation();
  const [getConversation] = useLazyGetConservationByIdQuery();
  const features = useGetCapabilitiesQuery().data?.features;
  const [pending, setPending] = useState<Turn | null>(null);
  const [failures, setFailures] = useState<FailedTurn[]>([]);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [waiting, setWaiting] = useState<string[]>([]);
  // Ревизия, подтверждённая запуском генерации в этой сессии (для статуса «подтверждена rN»).
  const [launched, setLaunched] = useState<Record<string, number>>({});
  // Источники из ядра знаний (knowledge_status + sources из ответа /chat). В истории разговора их нет, поэтому храним в памяти.
  const [knowledge, setKnowledge] = useState<Record<string, { status: DialogChatOut['knowledge_status']; sources: KnowledgeSource[]; retry?: boolean }>>({});
  const lock = useRef(false);
  const visit = useRef({ conversationId, token: Symbol() });
  const watchedJobs = useRef(new Set<string>());
  const approvedByRevision = useRef<Record<string, DialogDraft>>({});
  const jobSnapshots = useRef<Record<string, DialogDraft>>({});
  const getApprovedDraft = useCallback((id: string) => jobSnapshots.current[id], []);

  useLayoutEffect(() => {
    visit.current = { conversationId, token: Symbol() };
  }, [conversationId]);

  const beginJob = useCallback((id: string, owner: string, revision?: number | null) => {
    if (revision != null) {
      const snapshot = approvedByRevision.current[`${owner}:${revision}`];
      if (snapshot) jobSnapshots.current[id] = snapshot;
    }
    if (watchedJobs.current.has(id)) return;
    watchedJobs.current.add(id);
    onCadJob(id, owner);
  }, [onCadJob]);

  const continueAfterJob = useCallback(async (owner: string, completedId: string) => {
    if (!watchedJobs.current.has(completedId)) return;
    try {
      const data = await getConversation(owner, false).unwrap();
      const generation = data.dialog_state?.generation;
      const nextId = generation?.active_job_id;
      if (nextId && nextId !== completedId) beginJob(nextId, owner, generation?.active_draft_revision);
      setWaiting((ids) => generation?.pending ? [...new Set([...ids, owner])] : ids.filter((id) => id !== owner));
      setNotices((values) => ({ ...values, [owner]: generation?.pending ? t('Следующая сборка ожидает завершения текущей.') : '' }));
    } catch {
      setWaiting((ids) => [...new Set([...ids, owner])]);
      setNotices((values) => ({ ...values, [owner]: t('Не удалось обновить очередь сборки. Проверяем состояние…') }));
    }
  }, [getConversation, beginJob]);

  const waitingOwner = waiting[0];
  const queue = useGetConservationByIdQuery(waitingOwner ?? skipToken, { pollingInterval: waitingOwner ? 2000 : 0, refetchOnMountOrArgChange: true });
  useEffect(() => {
    const data = queue.currentData;
    if (!waitingOwner || !data || data.id !== waitingOwner || queue.isFetching || queue.isError) return;
    const timer = window.setTimeout(() => {
      const generation = data.dialog_state?.generation;
      if (generation?.active_job_id) beginJob(generation.active_job_id, waitingOwner, generation.active_draft_revision);
      if (!generation?.pending) {
        setWaiting((ids) => ids.filter((id) => id !== waitingOwner));
        setNotices((values) => ({ ...values, [waitingOwner]: '' }));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [queue.currentData, queue.isFetching, queue.isError, waitingOwner, beginJob]);

  const perform = async (turn: Turn, retryOnce: boolean) => {
    if (lock.current) return;
    lock.current = true;
    setPending(turn);
    setFailures((items) => items.filter((item) => item.turn.request.request_id !== turn.request.request_id));
    setPrompt((current) => current?.conversationId === turn.conversationId
      ? turn.confirmation ? { ...current, requestId: turn.request.request_id } : null
      : current);
    setNotices((values) => ({ ...values, [turn.conversationId]: '' }));
    const before = dispatch((_, getState) => conversationApi.endpoints.getConservationById.select(turn.conversationId)(getState())).data?.messages;
    try {
      const response = await sendChat({ conversationId: turn.conversationId, request: turn.request, retryOnce }).unwrap();
      // A newer accepted draft supersedes failed edits, not pending requests or access gates.
      if (['draft_updated', 'generation_started', 'generation_pending'].includes(response.action)) {
        setFailures((items) => items.filter((item) =>
          item.turn.conversationId !== turn.conversationId || item.gate || item.running));
      }
      const currentVisit = visit.current.conversationId === turn.conversationId && visit.current.token === turn.visit;
      if (response.knowledge_status && response.knowledge_status !== 'not_requested') {
        setKnowledge((values) => ({ ...values, [response.assistant_message.id]: { status: response.knowledge_status, sources: response.sources ?? [],
          // T185: Ядро не ответило (таймаут/ошибка) или файл ещё читается — кнопка «Повторить» под ответом
          retry: response.knowledge_status === 'unavailable' || Boolean(response.options?.includes(KNOWLEDGE_RETRY)) } }));
      }
      setPrompt((current) => current?.conversationId === turn.conversationId ? null : current);
      // Для сборки подтверждение — карточка «Как я понял» в ленте (draft.confirm_card), отдельное окно не нужно
      if (response.action === 'draft_updated' && response.draft.ready_to_generate && !response.draft.confirm_card && currentVisit) {
        setPrompt({ conversationId: turn.conversationId, draft: structuredClone(response.draft) });
      }
      if (turn.confirmation && turn.request.expected_draft_revision != null
        && (response.action === 'generation_started' || response.action === 'generation_pending')) {
        const revision = turn.request.expected_draft_revision;
        setLaunched((values) => ({ ...values, [turn.conversationId]: revision }));
      }
      if (response.action === 'generation_started') {
        if (response.generation.active_job_id) beginJob(response.generation.active_job_id, turn.conversationId, response.generation.active_draft_revision);
        else setNotices((values) => ({ ...values, [turn.conversationId]: t('Сервер не вернул ID CAD-задачи. Генерация не подтверждена.') }));
      }
      if (response.action === 'generation_pending') {
        setNotices((values) => ({ ...values, [turn.conversationId]: t('Следующая сборка ожидает завершения текущей.') }));
        if (response.generation.active_job_id) beginJob(response.generation.active_job_id, turn.conversationId, response.generation.active_draft_revision);
        else setWaiting((ids) => [...new Set([...ids, turn.conversationId])]);
      }
    } catch (error) {
      const draft = staleDraft(error);
      const currentVisit = visit.current.conversationId === turn.conversationId && visit.current.token === turn.visit;
      if (draft) {
        const message = t('Параметры изменились. Проверьте актуальную сводку и подтвердите её заново.');
        // В теле 409 свежий черновик: обновляем dialog_state, чтобы карточка «Как я понял» показала новую ревизию
        dispatch(conversationApi.util.updateQueryData('getConservationById', turn.conversationId, (data) => {
          if (data.dialog_state) data.dialog_state.draft = draft;
        }));
        if (draft.confirm_card) setNotices((values) => ({ ...values, [turn.conversationId]: message }));
        else if (currentVisit) setPrompt({ conversationId: turn.conversationId, draft: structuredClone(draft), notice: message });
        else setNotices((values) => ({ ...values, [turn.conversationId]: message }));
      } else {
        // Ограничение пробного режима или тарифа (T132, 402/403/429 — не повторяются): в ленте текст с кнопкой регистрации или тарифа
        const gate = gateFromError(error);
        const fetchError = error && typeof error === 'object' && 'status' in error ? error as FetchBaseQueryError : null;
        const retryable = fetchError && canRetryChat(fetchError);
        setFailures((items) => [...items.filter((item) => item.turn.request.request_id !== turn.request.request_id), { turn, message: errorMessage(error, features), retryable: Boolean(retryable), gate,
          running: fetchError && isChatStillRunning(fetchError) ? { before } : undefined }]);
        if (gate && turn.confirmation) setPrompt(null);
        else if (turn.confirmation && currentVisit && !confirmationSnapshots.current[turn.request.request_id]?.confirm_card) {
          setPrompt((current) => current ?? {
            conversationId: turn.conversationId,
            draft: confirmationSnapshots.current[turn.request.request_id],
            requestId: turn.request.request_id,
          });
        }
      }
    } finally {
      lock.current = false;
      setPending(null);
    }
  };

  // Повтор после 504/таймаута — только когда ход сохранён, иначе второй вызов LLM; хода ещё нет в истории —
  // ничего не отправляем, в ленте остаётся «Ответ ещё готовится…» (ленивый чанк chatTurnSaved)
  const resend = (failed: FailedTurn) => void import('./chatTurnSaved').then(({ resendRunning }) => resendRunning(failed,
    () => getConversation(failed.turn.conversationId, false).unwrap(), () => void perform({ ...failed.turn, visit: visit.current.token }, false)));


  const confirmationSnapshots = useRef<Record<string, DialogDraft>>({});
  const submit = (text: string, productId?: string) => {
    if (!conversationId || !text.trim() || text.trim().length > 12000 || lock.current) return false;
    const turn: Turn = {
      conversationId, request: Object.freeze({ request_id: createUUID(), text: text.trim(), ...(productId ? { product_id: productId } : {}) }),
      confirmation: false, visit: visit.current.token, createdAt: new Date().toISOString(),
    };
    // Цель Метрики: первый запрос в Лаборатории за визит
    reachGoalOnce('generation_start');
    void perform(turn, true);
    return true;
  };
  // fallback — актуальный draft диалога для запуска из панели «Спецификация», когда карточка подтверждения закрыта.
  const confirm = (fallback?: DialogDraft) => {
    const current = prompt?.conversationId === conversationId ? prompt
      : fallback && conversationId ? { conversationId, draft: fallback, requestId: undefined } : null;
    // Карточка «Как я понял» (сборка): запуск разрешён, если она не блокирует; ревизия — confirm_card.revision
    const card = current?.draft.confirm_card;
    if (!current || (card ? card.blocking : !current.draft.ready_to_generate) || lock.current) return;
    const previous = failures.find((item) => item.turn.request.request_id === current.requestId);
    if (previous) {
      if (previous.retryable) resend(previous);
      return;
    }
    const request = Object.freeze({ request_id: createUUID(), text: 'Сгенерируй модель', expected_draft_revision: card?.revision ?? current.draft.revision });
    confirmationSnapshots.current[request.request_id] = structuredClone(current.draft);
    approvedByRevision.current[`${current.conversationId}:${request.expected_draft_revision}`] = structuredClone(current.draft);
    void perform({ conversationId: current.conversationId, request, confirmation: true, visit: visit.current.token, createdAt: new Date().toISOString() }, true);
  };
  const retry = (id: string) => {
    const failed = failures.find((item) => item.turn.request.request_id === id);
    if (failed?.retryable && !lock.current) {
      resend(failed);
    }
  };
  const visiblePrompt = prompt?.conversationId === conversationId ? prompt : null;
  const promptFailure = failures.find((item) => item.turn.request.request_id === visiblePrompt?.requestId);
  const optimisticMessage: Message | null = pending ? {
    id: `optimistic-${pending.request.request_id}`, conversation_id: pending.conversationId,
    role: 'user', content: pending.request.text, cad_state_id: null, has_model_params: false, created_at: pending.createdAt,
  } : null;

  return {
    submit, confirm, retry, continueAfterJob, getApprovedDraft,
    // T225: после перезагрузки — продолжить слежение за задачей из dialog_state.generation.active_job_id
    resumeJob: beginJob,
    dismiss: () => { if (!lock.current) setPrompt(null); },
    hideForNavigation: () => setPrompt(null),
    knowledge,
    prompt: visiblePrompt,
    promptError: promptFailure?.message ?? null,
    promptCanRetry: promptFailure?.retryable ?? false,
    promptHasFailed: Boolean(promptFailure),
    failures: failures.filter((item) => item.turn.conversationId === conversationId),
    // T132: лимит токенов или генераций тарифа исчерпан — диалог остановлен (лимит общий для аккаунта)
    stopped: failures.some(({ gate }) => gate?.code.endsWith('_reached')),
    // PRO: доля израсходованного лимита из последнего ответа диалога (с 80 %)
    usage: chat.data?.usage_warning,
    notice: conversationId ? notices[conversationId] : '',
    busy: Boolean(pending),
    isConfirming: Boolean(pending?.confirmation),
    pendingConversationId: pending?.conversationId,
    // T186: request_id текущего хода — для опроса этапа ответа
    pendingRequestId: pending?.request.request_id,
    optimisticMessage,
    queueBusy: Boolean(conversationId && waiting.includes(conversationId)),
    launchedRevision: conversationId ? launched[conversationId] ?? null : null,
  };
}

export type ConversationChat = ReturnType<typeof useConversationChat>;
