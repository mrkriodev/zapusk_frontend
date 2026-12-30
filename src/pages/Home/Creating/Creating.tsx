import { Eye, Plus, Users } from "lucide-react";
import { ScrollRail } from "./components/ScrollRail";
import SelectionActions from "../../../components/SelectionActions";
import { railAnswers } from "./utils/railAnswers";
import Layout from "../../../components/Layout";
import { HEADER_CLEAR, HERO_CENTER_CLEAR, PAGE_HERO_TOP } from "../../../components/pageLayout";
import { useLocation, useNavigate } from "react-router-dom";
import { Suspense, useCallback, useEffect, useLayoutEffect, useState, useRef, useMemo, useSyncExternalStore } from "react";
import { lazyChunk } from "../../../utils/lazyChunk";
import { useDispatch } from "react-redux";
import type { CadVersionModel, Chat } from "../../../types/UITypes/creatingTypes";
import type { Message } from "../../../types/apiTypes/MessageTypes";
import type { DialogDraft } from "../../../types/apiTypes/DialogTypes";
import { KNOWLEDGE_RETRY } from "../../../types/apiTypes/DialogTypes";
import type { CadTarget } from "../../../cadDownload/cadDownloads";
import ChatItem from "./components/chat/ChatItem";
import ErrorMessage from "./components/chat/ErrorMessage";
import LoadingMessage from "./components/chat/LoadingMessage";
import MessageItem, { type ClarifyParams } from "./components/chat/MessageItem";
import DeleteModal from "./components/modals/DeleteModal";
import CreateModal from "./components/modals/CreateModal";
import GenerateModal from "./components/modals/GenerateModal";
import {
  conversationApi,
  useCreateConversationMutation,
  useDeleteConversationMutation,
  useGetConservationByIdQuery,
  useGetConversationsQuery,
} from "../../../api/repository/ConversationsApi";
import { skipToken } from "@reduxjs/toolkit/query";
import { useGetJobByIdQuery } from "../../../api/repository/JobsApi";
import {
  cadApi,
  useGetCadVersionsQuery,
} from "../../../api/repository/CadApi";
import CadModalList from "./components/modals/CadModalList";
import { useLaunchEstimate } from "../../../lab/launch/useLaunchEstimate";
import FemReports from "./components/fem/FemReports";
import { useConversationFem } from "./hooks/useConversationFem";
import { useConversationChat } from "./hooks/useConversationChat";
import { JOB_POLL_FAST_MS, JOB_POLL_MS, JOB_POLL_SLOW_MS, JOB_POLL_TIMEOUT_MS } from "../../../constants/constants";
import { InputSendLine } from "./components/chat/InputSendLine";
import { baseApi } from "../../../api/baseApi";
import type { AppDispatch } from "../../../store/store";
import { localizeSummary, paramLabel, paramUnit, useLocalizedCapabilities } from "../../../glossary/capabilityLabels";
import { useParamGlossary } from "../../../glossary/paramGlossary";
import { useProductSelection } from "./hooks/useProductSelection";
import CatalogWelcome, { CatalogHints } from "./components/catalog/CatalogWelcome";
import CadResultCard from "./components/cad/CadResultCard";
import { useJobPercent } from "./components/cad/useJobPercent";
import CadJobCard from "./components/cad/CadJobCard";
import CadReportModal from "./components/cad/CadReportModal";
import { cadKey, isCadState, mergeCadVersions } from "./components/cad/cadPresentation";
import type { CadPresentation } from "./components/cad/cadPresentation";
import { getLang, subscribeLang, t } from "../../../i18n/i18n";
import LazyStudioViewer from "../../../studio/LazyStudioViewer";
import { useStudioAccess } from "../../../studio/access";
import { AccessSlot } from "../../../access/lazy";
import { useAuth } from "../../../auth/authStore";
import { requireAuth, takeIntent } from "../../../auth/guard";
import SpecPanel from "./components/spec/SpecPanel";
import { MathScope } from "../../../math/MathText";
import type { stripConfirmCardText } from "./utils/confirmCardText";
import AttachButton, { DropZone } from "../../../chatFiles/AttachButton";
import { formatSize } from "../../../userFiles/texts";
import { useLabAttachments } from "../../../chatFiles/useLabAttachments";
import { jobStartedAt, savedJobStartedAt, saveJobStartedAt } from "./utils/jobClock";
import { serverAgeMs } from "../../../api/serverClock";
import { sameUserId } from "../../../utils/userId";
// T184: сообщение-вложение и карточка «Как я понял» по файлу — отдельный чанк, только в сборке с «Моими файлами»
const ChatAttachment = lazyChunk(() => import("../../../chatFiles/ChatAttachment"));
// Окно «Параметры модели» открывается по кнопке — отдельным чанком вместе с карточками глоссария (T76)
const ModelParamsViewer = lazyChunk(() => import("./components/cad/ModelParamsViewer"));
// Карточка «Как я понял» (T80) — отдельный чанк, грузится только для сборки, когда бэкенд ждёт подтверждения
const ConfirmCard = lazyChunk(() => import("./components/chat/ConfirmCard"));
const LocalDocumentReader = import.meta.env.VITE_ENABLE_KOMPAS_LAB === "1"
  ? lazyChunk(() => import("./components/local-docs/LocalDocumentReader"))
  : null;

/** «Объект не найден» между пересозданиями Creating при смене языка */
const notFoundMemo = { value: false };

export default function Creating() {
  const dispatch = useDispatch<AppDispatch>();
  // гет и мемо список чатов; гостю список проектов не запрашиваем и «Недавние объекты» не показываем (T183)
  const { token, user: authUser } = useAuth();
  const { data: conversationsData, isLoading: conversationsLoading, error: conversationsError} = useGetConversationsQuery(undefined, { skip: !token });
  // Объекты-сироты, удаляемые после неудачной загрузки: скрыты сразу, не дожидаясь ответа DELETE и обновления списка
  const [discarded, setDiscarded] = useState<ReadonlySet<string>>(() => new Set());
  const chats = useMemo(
    () => (token ? (conversationsData?.items ?? []).filter((chat) => !discarded.has(chat.id)) : []),
    [token, conversationsData?.items, discarded],
  );

  // стейт для селекта чата + тянем сообщения + все кады
  // Переход из «Ядра знаний»: открыть созданный чат и подставить вопрос
  const location = useLocation();
  const navigate = useNavigate();
  const [handoff] = useState(() => location.state as { chatId?: string; prefill?: string; openCreate?: boolean; newProject?: boolean } | null);
  const [selectedChat, setActiveChat] = useState<string | null>(handoff?.chatId ?? null);
  // Переход из справочника с готовым запросом (state.prefill без newProject): текст встаёт в последний объект — см. ниже
  const [prefillToLast, setPrefillToLast] = useState(() => Boolean(handoff?.prefill && !handoff.newProject && !handoff.chatId));
  // Ссылка из уведомления: /?conversation={id}&version={n} — открыть диалог и прокрутить к версии CAD
  // null — адрес ещё не разбирали (первый рендер): объект из handoff.chatId не сбрасываем
  const [deepSearch, setDeepSearch] = useState<string | null>(null);
  const [scrollVersion, setScrollVersion] = useState<string | null>(null);
  if (location.search !== deepSearch) {
    const first = deepSearch === null;
    setDeepSearch(location.search);
    const q = new URLSearchParams(location.search);
    const conv = q.get("conversation");
    if (conv) {
      setActiveChat(conv);
      setScrollVersion(q.get("version"));
    } else if (!first) {
      // 09.12 (Игорь): переход на /lab без ?conversation (пункт меню «Лаборатория») — стартовая страница, а не объект
      setActiveChat(null);
      setPrefillToLast(false);
    }
  }
  // 09.12 (Игорь): /lab открывает стартовую страницу Лаборатории, а не последний объект. Объект открывается только по
  // ?conversation, handoff.chatId или явному выбору. Исключение — переход из справочника с готовым запросом (state.prefill
  // без newProject): как раньше, текст встаёт в последний объект.
  // Срабатывает один раз (ревью #221): как только список объектов пришёл, последний объект становится обычным выбранным,
  // а дальше /lab ведёт себя как всегда — пункт меню «Лаборатория» и удаление открытого объекта дают стартовую страницу.
  if (prefillToLast && (selectedChat || chats.length)) {
    setPrefillToLast(false);
    if (!selectedChat) setActiveChat(chats[0].id);
  }
  // Удаляемый объект не становится открытым, даже если его id вернётся из адреса (?conversation=) позже сброса
  const activeChat = selectedChat && !discarded.has(selectedChat) ? selectedChat : null;
  // T189: у открытого объекта свой адрес /?conversation=<id> — перезагрузка, закладка и ссылка открывают его же.
  // version из уведомления одноразовый (прокрутка к версии уже запомнена) — убираем; историю не засоряем (replace).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("conversation") === activeChat && !q.has("version")) return;
    if (!activeChat && !q.has("conversation") && !q.has("version")) return;
    if (activeChat) q.set("conversation", activeChat);
    else q.delete("conversation");
    q.delete("version");
    const rest = q.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : "" }, { replace: true, state: location.state });
  }, [activeChat, location.search, location.pathname, location.state, navigate]);
  const { currentData: conversationsIdData, refetch: refetchConversation, error: conversationError } = useGetConservationByIdQuery(activeChat ?? skipToken);
  // Объекта X нет (удалён или чужая ссылка): GET /conversations/X = 404 — стартовая /lab и короткое «Объект не найден».
  // Уведомление снимается, как только открыт или создан другой объект
  // Смена языка пересоздаёт дерево (I18nProvider, key={lang}) — уведомление переживает её через notFoundMemo (smoke #229);
  // уход со страницы (размонтирование без смены языка) и новый объект его снимают
  const [notFound, setNotFound] = useState(() => notFoundMemo.value);
  useEffect(() => { notFoundMemo.value = notFound; }, [notFound]);
  useEffect(() => {
    const mountedLang = getLang();
    return () => { if (getLang() === mountedLang) notFoundMemo.value = false; };
  }, []);
  // Объект из загруженного списка не считаем пропавшим: 404 тогда — сбой ответа, а не удалённый объект
  const missing = Boolean(activeChat && conversationError && "status" in conversationError && conversationError.status === 404
    && !chats.some((chat) => chat.id === activeChat));
  if (missing) {
    setActiveChat(null);
    setNotFound(true);
  } else if (notFound && activeChat) {
    setNotFound(false);
  }
  const messages = useMemo(() => conversationsIdData?.messages ?? [], [conversationsIdData?.messages]);
  // Hotfix (prod после #223): открытого объекта может не быть в загруженном списке — список пришёл до POST /conversations
  // (пустой аккаунт, переход с главной, «Новый объект») или объект старше первых 50. Тогда он берётся из GET /conversations/<id>
  // и стоит первым в «Недавних», а экран объекта не зависит от того, успел ли обновиться список.
  const openDetail = conversationsIdData && conversationsIdData.id === activeChat ? conversationsIdData : null;
  const listedChats = useMemo<Chat[]>(() => {
    if (!token || !openDetail || chats.some((chat) => chat.id === openDetail.id)) return chats;
    const { id, user_id, title, current_version, message_count, created_at, updated_at } = openDetail;
    return [{ id, user_id, title, current_version, message_count, created_at, updated_at }, ...chats];
  }, [token, openDetail, chats]);
  // Объект проекта: view — автор открыл только чтение, edit — участник работает с чужим объектом (платит он сам)
  const viewOnly = openDetail?.access === "view";
  const sharedEdit = openDetail?.access === "edit";
  const sharedId = viewOnly || sharedEdit ? activeChat : null;
  const { currentData: cadVersionsData } = useGetCadVersionsQuery(activeChat ?? skipToken);

  const capabilities = useLocalizedCapabilities();
  const glossary = useParamGlossary();
  const lang = useSyncExternalStore(subscribeLang, getLang);
  const selection = useProductSelection(conversationsIdData, capabilities.data?.products);
  const [cadResults, setCadResults] = useState<Record<string, CadPresentation>>({});
  const [reportPresentation, setReportPresentation] = useState<CadPresentation | null>(null);
  const [viewTarget, setViewTarget] = useState<{ conversationId: string; version: number } | null>(null);
  const cadVersions = useMemo(() => mergeCadVersions(activeChat,
    cadVersionsData?.items ?? [], [conversationsIdData?.current_cad],
    Object.values(cadResults).map((item) => item.cad)), [activeChat, cadVersionsData?.items, conversationsIdData?.current_cad, cadResults]);
  const currentCad = cadVersions.at(-1) ?? conversationsIdData?.current_cad;
  const presentationFor = (cad: typeof cadVersions[number]): CadPresentation => ({
    ...cadResults[cadKey(cad)], cad, notes: cadResults[cadKey(cad)]?.notes ?? [],
  });

  // post создаем чат
  const [createConversation] = useCreateConversationMutation();

  // сайд бар дл мобилок
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // стейт и запрос для удаления чата
  const [chatToDelete, setChatToDelete] = useState<Chat | null>(null);
  const [deleteConversation] = useDeleteConversationMutation();

  // стейт и реф для модалки списка кадов
  const [modelsPopoverChatId, setModelsPopoverChatId] = useState<string | null>(null);
  const [modelsAnchorTop, setModelsAnchorTop] = useState<number | null>(null);
  const modelsPopoverRef = useRef<HTMLDivElement | null>(null);

  const chatListRef = useRef<HTMLUListElement>(null);
  const followMessages = useRef(true);
  const previousChat = useRef(activeChat);

  // С лендинга (newProject) текст ждёт создания нового объекта и в поле открытого сейчас объекта не попадает
  const [input, setInput] = useState(handoff?.newProject ? "" : handoff?.prefill ?? ""); // стейт для строки ввода
  const [mobileView, setMobileView] = useState<"dialog" | "spec">("dialog"); // переключатель «Диалог / Спецификация» до lg
  // T169: «Спецификацию» можно закрыть крестиком. Панель только прячется (CSS), поэтому правка в ней не теряется.
  const [specOpen, setSpecOpen] = useState(true);
  const specTabRef = useRef<HTMLButtonElement>(null);
  const specReopenRef = useRef<HTMLButtonElement>(null);
  // Фокус — туда, откуда панель открывается снова: кнопка в шапке (компьютер) или вкладка (телефон)
  const closeSpec = useCallback(() => {
    setSpecOpen(false);
    setMobileView("dialog");
    requestAnimationFrame(() => (specReopenRef.current?.offsetParent ? specReopenRef : specTabRef).current?.focus());
  }, []);
  const openSpec = () => { setSpecOpen(true); setMobileView("spec"); };
  // T207 (d46): «Исправить параметры» у ошибки генерации — «Спецификация» открыта, фокус на ней
  const specPanelRef = useRef<HTMLElement>(null);
  const openSpecToFix = () => {
    openSpec();
    requestAnimationFrame(() => specPanelRef.current?.focus());
  };
  useEffect(() => {
    if (handoff) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- один раз на переход; search нужен только текущий
  }, [handoff, navigate, location.pathname]);
  const studio = useStudioAccess();
  const [paramsTarget, setParamsTarget] = useState<{ conversationId: string; version: number; productId?: string } | null>(null);
  
  // гет списка всех кадов
  const { currentData: modalCadVersionsData, isLoading: isModalCadVersionsLoading } = useGetCadVersionsQuery(modelsPopoverChatId ?? skipToken);

  // стейты для поллинга
  const [activeJob, setActiveJob] = useState<{jobId: string; conversationId: string; paused?: boolean;} | null>(null);
  const [jobFailure, setJobFailure] = useState<{conversationId: string; message: string;} | null>(null);
  const canPollJob = Boolean(activeJob && !activeJob.paused);
  // T218: когда начали следить за задачей (часы браузера; T224 — из sessionStorage по job_id) и перешли ли на редкий опрос
  const jobStartedRef = useRef<{ jobId: string; at: number } | null>(null);
  // T225: задачи, подхваченные из dialog_state после перезагрузки (каждую — один раз)
  const resumedJobs = useRef(new Set<string>());
  const [slowJobId, setSlowJobId] = useState<string | null>(null);
  const jobSlow = Boolean(activeJob && !activeJob.paused && slowJobId === activeJob.jobId);
  const [readingCad, setReadingCad] = useState(false);
  const startJob = useCallback((jobId: string, conversationId: string) => {
    setJobFailure((current) => current?.conversationId === conversationId ? null : current);
    setActiveJob({ jobId, conversationId });
  }, []);
  const dialog = useConversationChat(activeChat, startJob);
  const { continueAfterJob, getApprovedDraft } = dialog;
  const cadBusy = dialog.busy || dialog.queueBusy || Boolean(activeJob);
  const fem = useConversationFem(activeChat, currentCad, cadBusy, startJob, selection.productId);


  // хук поллинга сообщения
  const {
    currentData: jobData,
    error: jobError,
    isError: isJobError,
    isFetching: isJobFetching,
    refetch: refetchJob,
  } = useGetJobByIdQuery(
    activeJob?.jobId ?? skipToken,
    {
      pollingInterval: canPollJob ? (jobSlow ? JOB_POLL_SLOW_MS : JOB_POLL_MS) : 0,
      skipPollingIfUnfocused: true,
    },
  );

  // процент выполнения генерации: данные сервера или оценка по времени
  const jobPercent = useJobPercent(
    activeJob?.jobId ?? null,
    jobData && jobData.id === activeJob?.jobId ? jobData : undefined,
    Boolean(activeJob?.paused),
  );

  const refreshCompletedConversation = useCallback((conversationId: string) => {
    dispatch(
      baseApi.util.invalidateTags([
        "Conversations",
        { type: "Messages", id: conversationId },
        { type: "Cad", id: conversationId },
      ]),
    );
  }, [dispatch]);

  // юзеффект таймер поллинга (T218): 12 мин раз в 2 с, затем раз в 20 с до 30 мин, затем пауза с кнопкой — без ошибки в консоли
  useEffect(() => {
    if (!activeJob || activeJob.paused) return;
    if (jobStartedRef.current?.jobId !== activeJob.jobId) {
      // T225: задача, подхваченная после перезагрузки, без записи в sessionStorage — отсчёт от created_at задачи (ждём её ответ)
      const resumedJob = resumedJobs.current.has(activeJob.jobId) && savedJobStartedAt(activeJob.jobId) == null;
      const loaded = jobData?.id === activeJob.jobId ? jobData : null;
      if (resumedJob && !loaded) return;
      const age = loaded ? serverAgeMs(loaded.created_at) : NaN;
      jobStartedRef.current = { jobId: activeJob.jobId, at: jobStartedAt(activeJob.jobId, Number.isFinite(age) ? Date.now() - Math.max(age, 0) : null) };
    }
    const elapsed = Date.now() - jobStartedRef.current.at;

    const slowId = window.setTimeout(() => setSlowJobId(activeJob.jobId), Math.max(JOB_POLL_FAST_MS - elapsed, 0));
    const timeoutId = window.setTimeout(() => {
      setJobFailure({
        conversationId: activeJob.conversationId,
        message:
          t("Наблюдение за CAD приостановлено по времени. Обновите статус той же задачи."),
      });
      // после «Повторить чтение» — снова редкий опрос ещё на (30 − 12) мин
      jobStartedRef.current = { jobId: activeJob.jobId, at: Date.now() - JOB_POLL_FAST_MS };
      saveJobStartedAt(activeJob.jobId, jobStartedRef.current.at);
      setActiveJob({ ...activeJob, paused: true });
    }, Math.max(JOB_POLL_TIMEOUT_MS - elapsed, 0));

    return () => {
      window.clearTimeout(slowId);
      window.clearTimeout(timeoutId);
    };
  }, [activeJob, jobData, refreshCompletedConversation]);

  // юзеффект ошибки поллинга
  useEffect(() => {
    if (!activeJob || activeJob.paused || !isJobError || !jobError) return;

    console.error("Ошибка polling job:", jobError);
    const failureTimeoutId = window.setTimeout(() => {
      setJobFailure({
        conversationId: activeJob.conversationId,
        message:
          t("Не удалось получить статус CAD. Можно повторить чтение этой задачи."),
      });
      setActiveJob({ ...activeJob, paused: true });
    }, 0);

    return () => window.clearTimeout(failureTimeoutId);
  }, [jobError, isJobError, activeJob, refreshCompletedConversation]);

  // юзеффект отслеживания статуса поллинга
  useEffect(() => {
    if (!jobData || !activeJob || activeJob.paused || isJobFetching || jobData.id !== activeJob.jobId) return;

    if (jobData.status === "done") {
      const completionTimeoutId = window.setTimeout(() => {
        const cad = jobData.result?.cad_state;
        if (jobData.kind === 'fem' || jobData.conversation_id !== activeJob.conversationId || !isCadState(cad, activeJob.conversationId)) {
          setJobFailure({ conversationId: activeJob.conversationId, message: t('Задача завершена, но сервер не вернул корректный CAD-результат. Обновите ответ задачи.') });
          setActiveJob({ ...activeJob, paused: true });
          return;
        }
        setCadResults((items) => ({ ...items, [cadKey(cad)]: {
          cad, notes: jobData.result?.notes ?? [], confirmedDraft: getApprovedDraft(activeJob.jobId),
        } }));
        dispatch(cadApi.util.updateQueryData('getCadVersions', cad.conversation_id, (cached) => {
          const index = cached.items.findIndex((item) => item.version === cad.version);
          if (index < 0) cached.items.push(cad);
          else cached.items[index] = cad;
          cached.current_version = Math.max(cached.current_version ?? 0, cad.version);
        }));
        dispatch(conversationApi.util.updateQueryData('getConservationById', cad.conversation_id, (cached) => {
          if (!cached.current_cad || cached.current_cad.version <= cad.version) {
            cached.current_cad = cad;
            cached.current_version = cad.version;
          }
          const assistant = jobData.result?.assistant_message;
          if (assistant && !cached.messages.some((message) => message.id === assistant.id)) cached.messages.push(assistant);
        }));
        setJobFailure((current) => current?.conversationId === activeJob.conversationId ? null : current);
        setActiveJob(null);
        refreshCompletedConversation(activeJob.conversationId);
        void continueAfterJob(activeJob.conversationId, activeJob.jobId);
      }, 0);
      return () => window.clearTimeout(completionTimeoutId);
    }

    if (jobData.status === "error") {
      const failureTimeoutId = window.setTimeout(() => {
        setJobFailure({
          conversationId: activeJob.conversationId,
          message:
            jobData.error ??
            t("Во время генерации произошла ошибка. Уточните запрос и попробуйте снова."),
        });
        setActiveJob(null);
        refreshCompletedConversation(activeJob.conversationId);
        void continueAfterJob(activeJob.conversationId, activeJob.jobId);
      }, 0);

      return () => window.clearTimeout(failureTimeoutId);
    }
  }, [jobData, activeJob, isJobFetching, refreshCompletedConversation, continueAfterJob, getApprovedDraft, dispatch]);

  // функция удаления чата
  const handleDeleteChat = async (chat: Chat) => {
    try {
      await deleteConversation(chat.id).unwrap();

      setChatToDelete(null);
      setIsSidebarOpen(false);
      setModelsPopoverChatId((current) =>
        current === chat.id ? null : current,
      );

      if (activeChat === chat.id) {
        // Удалили открытый объект — стартовая страница Лаборатории (09.12), а не следующий объект
        dialog.hideForNavigation();
        setActiveChat(null);
      }
    } catch (error) {
      console.error("Ошибка удаления чата:", error);
    }
  };

  const [isModalCreate, setIsModalCreate] = useState<boolean>(() => Boolean(handoff?.openCreate)); // стейт показа модалки создания чата 
  const [newChatName, setNewChatName] = useState(""); // стейт имя нового чата

  // Нужен фокус после создания объекта с лендинга: "catalog" — ещё не ставили, "input" — каталог уже в фокусе, ждём поле
  // (ref: эффект ниже перезапускается по готовности каталога и поля — activeChat, catalogReady, isInputDisabled)
  const focusPending = useRef<"catalog" | "input" | null>(null);
  // коллбек создания чата
  const handleCreateChat = async () => {
    // T180: объекты — только в аккаунте; название сохраняется до входа
    if (!requireAuth("lab_create", newChatName)) return;
    try {
      const newConversation = await createConversation({
        title: newChatName.trim() || t("Новый объект"),
      }).unwrap();

      dialog.hideForNavigation();
      setActiveChat(newConversation.id);
      // Hotfix: фокус, как при переходе с главной — каталог изделий, после выбора изделия поле ввода
      focusPending.current = "catalog";

      setNewChatName("");
      setIsModalCreate(false);
      setIsSidebarOpen(false);
    } catch (error) {
      console.error("Ошибка создания чата:", error);
    }
  };
  // 09.12 (Игорь): «Опишите деталь» на лендинге открывает НОВЫЙ объект — тот же запрос, что у «Новый объект», с названием
  // по умолчанию; текст встаёт в поле ввода нового объекта и не отправляется. Старые объекты не меняются. Если создать не
  // удалось — окно «Новый объект» (можно повторить), текст остаётся в поле. Один раз на переход (ref — от двойного эффекта)
  const newProjectStarted = useRef(false);
  const hideDialog = useRef(dialog.hideForNavigation);
  useEffect(() => { hideDialog.current = dialog.hideForNavigation; });
  const startNewProject = useCallback(async (text: string) => {
    if (newProjectStarted.current) return;
    newProjectStarted.current = true;
    try {
      const created = await createConversation({ title: t("Новый объект") }).unwrap();
      hideDialog.current();
      setActiveChat(created.id);
      setIsSidebarOpen(false);
    } catch (error) {
      console.error("Ошибка создания чата:", error);
      setIsModalCreate(true);
    }
    setInput(text);
    // Фокус — в поле ввода нового объекта (ревью #221). Пока изделие не выбрано, поле закрыто — тогда фокус на первом
    // изделии каталога, а в поле он переходит, как только оно откроется (эффект ниже, по готовности каталога и поля)
    focusPending.current = "catalog";
  }, [createConversation]);
  // коллбек отмены создания чата
  // T180: после входа — к начатому действию: окно создания с названием или объект с набранным текстом
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      const created = takeIntent<string>("lab_create");
      if (created) {
        setNewChatName(created.data ?? "");
        setIsModalCreate(true);
      }
      // С лендинга: вошедший — state.newProject, гость после входа — отложенное действие lab_new
      const fresh = handoff?.newProject ? { data: handoff.prefill } : takeIntent<string>("lab_new");
      if (fresh) void startNewProject(fresh.data ?? "");
      const [chat, text] = takeIntent<[string | null, string]>("lab_prompt")?.data ?? [];
      if (chat) setActiveChat(chat);
      if (text) setInput(text);
    });
    return () => window.clearTimeout(timer);
  }, [token, handoff, startNewProject]);
  const handleCancelCreateChat = () => {
    setNewChatName("");
    setIsModalCreate(false);
  };

  // коллбек открытия чата
  const handleSelectChat = (chatId: string) => {
    dialog.hideForNavigation();
    setActiveChat(chatId);
    setIsSidebarOpen(false);
    setModelsPopoverChatId(null);
  };

  // 
  useEffect(() => {
    if (!modelsPopoverChatId) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (modelsPopoverRef.current?.contains(event.target as Node)) return;

      setModelsPopoverChatId(null);
    };

    // Escape закрывает список моделей, как и остальные всплывающие окна (T74)
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModelsPopoverChatId(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modelsPopoverChatId]);

  // чат для которого тнужно найти все кады
  const modelsPopoverChat = listedChats.find((chat) => chat.id === modelsPopoverChatId);
  const hasChats = listedChats.length > 0;

  // флаги для поллинга 
  const isWaitingForMessage = Boolean(
    activeChat &&
      dialog.pendingConversationId === activeChat,
  );
  const isGeneratingModel = Boolean(activeJob);
  const isInputBusy = cadBusy || fem.busy || viewOnly;
  const isInputDisabled = isInputBusy || !activeChat || !selection.canEnter || dialog.stopped;
  // Каталог изделий нового объекта отрисован (те же условия, что у CatalogWelcome с кнопками)
  const catalogReady = Boolean(activeChat && messages.length === 0 && !currentCad && selection.canChoose && !dialog.busy
    && !capabilities.isError && capabilities.data?.products?.length);
  useEffect(() => {
    if (!focusPending.current) return;
    const field = document.getElementById("lab-chat-input") as HTMLInputElement | null;
    if (field && !isInputDisabled) {
      focusPending.current = null;
      field.focus({ preventScroll: true });
      return;
    }
    if (focusPending.current === "catalog" && catalogReady) {
      const first = document.querySelector("button[aria-pressed]") as HTMLButtonElement | null;
      if (!first) return;
      focusPending.current = "input";
      first.focus({ preventScroll: true });
    }
  }, [isInputDisabled, activeChat, catalogReady]);

  // T180: генерация и диалог — только в аккаунте; объект и набранный текст сохраняются до входа
  const signedIn = () => requireAuth("lab_prompt", [activeChat, input]);
  const handleAssistantSubmit = () => {
    if (isInputBusy || !selection.canEnter || !signedIn()) return;
    if (dialog.submit(input, selection.firstProductId)) {
      selection.markSubmitted();
      setInput("");
    }
  };
  const handleGenerate = () => {
    if (!isInputBusy && signedIn()) dialog.confirm();
  };
  // Запуск из панели «Спецификация» — тот же поток подтверждения, что в GenerateModal.
  const handleSpecLaunch = (draft: DialogDraft) => {
    if (!isInputBusy && signedIn()) dialog.confirm(draft);
  };
  // Правка значения в панели — уточнение в диалог через обычную отправку.
  const handleSpecClarify = (text: string) => {
    if (isInputBusy || !selection.canEnter || !signedIn()) return false;
    if (!dialog.submit(text, selection.firstProductId)) return false;
    selection.markSubmitted();
    return true;
  };
  // T184: файлы в чате — скрепка и перетаскивание; загрузка и чтение не блокируют диалог
  const attachments = useLabAttachments({
    conversationId: activeChat,
    ensureConversation: async (title) => {
      try {
        const created = await createConversation({ title }).unwrap();
        dialog.hideForNavigation();
        setActiveChat(created.id);
        return created.id;
      } catch (error) {
        console.error("Ошибка создания чата под файл:", error);
        return null;
      }
    },
    onMessages: (conversationId) => { dispatch(baseApi.util.invalidateTags([{ type: "Conversations", id: conversationId }])); },
    // Объект создан под файл, но файл не принят — удаляем, чтобы не оставалось пустой «сироты»
    // Сначала уходим с объекта и скрываем его: ошибка сразу на пустом экране, и следующий файл, выбранный
    // до ответа DELETE, создаёт новый объект, а не загружается в удаляемый. DELETE не прошёл — объект снова в списке.
    discardConversation: async (conversationId) => {
      setDiscarded((prev) => new Set(prev).add(conversationId));
      setActiveChat((current) => (current === conversationId ? null : current));
      try {
        await deleteConversation(conversationId).unwrap();
      } catch (error) {
        console.error("Ошибка удаления объекта после неудачной загрузки:", error);
        setDiscarded((prev) => { const next = new Set(prev); next.delete(conversationId); return next; });
      }
    },
  });
  const onAttachFiles = (files: File[]) => { void attachments.onFiles(files); };
  const renderLocalUploads = (list: ReturnType<typeof attachments.localFor>) => list.map((upload) => (
    <Suspense key={upload.uid} fallback={null}>
      <ChatAttachment name={upload.name} size={upload.size} limit={attachments.limit} errorMessage={upload.message}
        phase={upload.state === "error" ? { kind: "error", code: upload.code ?? "network" } : upload.state === "checking" ? { kind: "checking" }
          : { kind: "uploading", percent: upload.size ? Math.min(99, Math.floor((upload.loaded / upload.size) * 100)) : 0 }}
        onRetry={() => attachments.retry(upload.uid)} onDismiss={() => attachments.dismiss(upload.uid)} />
    </Suspense>
  ));
  const rawSpecDraft = conversationsIdData?.id === activeChat ? conversationsIdData?.dialog_state?.draft : undefined;
  // T151-15: подписи draft.summary приходят по-русски — показываем на языке сайта по ключу
  const specDraft = useMemo(() => rawSpecDraft && { ...rawSpecDraft, summary: localizeSummary(rawSpecDraft.summary, glossary, rawSpecDraft.product_id) ?? rawSpecDraft.summary },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lang: подписи через t()/getLang()
    [rawSpecDraft, glossary, lang]);
  const specGeneration = conversationsIdData?.id === activeChat ? conversationsIdData?.dialog_state?.generation : undefined;
  const specStarted = Boolean(selection.product && specDraft && (messages.length > 0 || currentCad || specDraft.revision > 0));
  // C4: оценка перед «Подтвердить и запустить» — для текущей ревизии черновика (кнопка в спецификации и карточка «Как я понял»)
  const launchEstimate = useLaunchEstimate(activeChat, specDraft?.revision);
  // Карточка «Как я понял»: draft.confirm_card из dialog_state (обновляется ответом /chat и телом 409)
  const confirmCard = specDraft?.confirm_card?.awaiting_confirmation ? specDraft.confirm_card : null;
  // Проверка пары ещё считается (pair_check.pending): результат придёт в GET /conversations/{id}, переспрашиваем до 5 раз
  const pairPending = Boolean(confirmCard && specDraft?.pair_check?.status === "pending");
  const pairPolls = useRef(0);
  useEffect(() => {
    if (!pairPending) { pairPolls.current = 0; return; }
    if (!activeChat || pairPolls.current >= 5) return;
    const timer = window.setTimeout(() => { pairPolls.current += 1; void refetchConversation(); }, 2000);
    return () => window.clearTimeout(timer);
  }, [pairPending, activeChat, refetchConversation, conversationsIdData]);
  const handleCardFix = () => {
    if (!isInputBusy && dialog.submit("Исправить", selection.firstProductId)) selection.markSubmitted();
  };
  // T225: после перезагрузки страницы продолжаем следить за идущей CAD-задачей диалога (generation.active_job_id)
  const { resumeJob } = dialog;
  const resumeId = specGeneration?.active_job_id ?? null;
  const resumeRevision = specGeneration?.active_draft_revision;
  useEffect(() => {
    if (!resumeId || !activeChat || viewOnly || activeJob || resumedJobs.current.has(resumeId)) return;
    resumedJobs.current.add(resumeId);
    const timer = window.setTimeout(() => resumeJob(resumeId, activeChat, resumeRevision), 0);
    return () => window.clearTimeout(timer);
  }, [resumeId, resumeRevision, activeChat, viewOnly, activeJob, resumeJob]);
  const specActiveTask = Boolean(activeJob || dialog.queueBusy || specGeneration?.active_job_id || specGeneration?.pending);
  const optimisticMessage = dialog.optimisticMessage;
  // Уточняющий вопрос: под последним ответом ассистента — параметры, которых ещё не хватает (с «i» из глоссария)
  const lastAssistantId = useMemo(() => [...messages].reverse().find((message) => message.role === "assistant")?.id ?? null, [messages]);
  // Пока карточка «Как я понял» на экране, её текстовую копию из последнего ответа ассистента не показываем
  // (функция грузится отдельным чанком вместе с карточкой, основной чанк не растёт)
  const [stripCardText, setStripCardText] = useState<typeof stripConfirmCardText | null>(null);
  useEffect(() => {
    if (confirmCard && !stripCardText) void import("./utils/confirmCardText").then((module) => setStripCardText(() => module.stripConfirmCardText));
  }, [confirmCard, stripCardText]);
  const lastAssistantMessage = useMemo(() => {
    const message = confirmCard && stripCardText && lastAssistantId ? messages.find((item) => item.id === lastAssistantId) : undefined;
    if (!message || !confirmCard || !stripCardText) return null;
    const content = stripCardText(message.content, confirmCard);
    return content === message.content ? null : { ...message, content };
  }, [confirmCard, stripCardText, lastAssistantId, messages]);
  const clarify = useMemo((): ClarifyParams | undefined => {
    const missing = specDraft && !specDraft.ready_to_generate ? specDraft.missing_inputs ?? [] : [];
    if (!missing.length) return undefined;
    // Подписи чипов уходят в /chat («топливо: керосин») — берём исходные русские из /capabilities и draft
    const rawProduct = capabilities.raw?.products.find((item) => item.id === selection.product?.id);
    const fields = [...(rawProduct?.fields ?? []), ...(capabilities.raw?.products.find((item) => item.id === "engine_assembly")?.fields ?? [])];
    const summary = rawSpecDraft?.summary ?? [];
    // Если одна половина пары уже выбрана, вторую предлагаем только из допустимых пар /capabilities.
    const pairs = capabilities.data?.propellant_pairs ?? [];
    const chosen = (key: string) => { const value = summary.find((item) => item.key === key)?.value; return typeof value === "string" ? value : undefined; };
    const pairFilter = (key: string, options?: string[] | null) => {
      const other = key === "oxidizer" ? "fuel" : key === "fuel" ? "oxidizer" : undefined;
      const picked = other && chosen(other);
      if (!options || !picked || !pairs.length) return options;
      const allowed = new Set(pairs.filter((pair) => pair[other as "fuel" | "oxidizer"] === picked).map((pair) => pair[key as "fuel" | "oxidizer"]));
      const filtered = options.filter((option) => allowed.has(option));
      return filtered.length ? filtered : options;
    };
    return {
      product: selection.product?.id,
      items: missing.map((key) => {
        const field = fields.find((item) => item.key === key);
        const named = summary.find((item) => item.key === key);
        const label = field?.label ?? named?.label ?? key;
        const unit = field?.unit ?? named?.unit;
        // Показ — по глоссарию /params/glossary?lang= (без записи в словаре подпись осталась бы русской), отправка — исходная label
        return { key, label, unit, title: paramLabel(glossary, key, label, selection.product?.id), unitTitle: paramUnit(unit), options: pairFilter(key, field?.options) };
      }),
    };
    // lang: подписи title пересчитываются при смене языка
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specDraft, rawSpecDraft, selection.product, capabilities.raw?.products, capabilities.data?.propellant_pairs, glossary, lang]);
  // Варианты чипов «Нужно уточнить» (T128): выбор уходит в /chat строкой «<поле>: <значение>»,
  // которую бэкенд разбирает без языковой модели; «Другое значение» ставит префикс в строку диалога.
  const prefillInput = (prefix: string) => {
    setInput(prefix);
    window.requestAnimationFrame(() => {
      const field = document.getElementById("lab-chat-input") as HTMLInputElement | null;
      field?.focus();
      field?.setSelectionRange(prefix.length, prefix.length);
      if (field) field.scrollLeft = field.scrollWidth;
    });
  };
  const clarifyWithActions: ClarifyParams | undefined = clarify && {
    ...clarify,
    pending: isWaitingForMessage,
    onPick: handleSpecClarify,
    onOther: prefillInput,
  };

  // Стартовая страница: ни один объект не открыт (09.12). Пока создаётся объект с лендинга — тоже она.
  // Hotfix: открытый объект (?conversation=X) показывается всегда, даже если списка нет или в нём X нет — раньше
  // при пустом списке (!hasChats) экран оставался стартовым, хотя объект уже создан и открыт. Гостю объектов нет (T180) — старт
  const showEmptyChatsState = (!activeChat || !token) && !conversationsLoading && !conversationsError;
  const inputPlaceholder = isGeneratingModel ? `${t("Идет генерация модели")}${jobPercent && !activeJob?.paused ? ` · ${jobPercent.estimated && jobPercent.value > 0 ? "≈" : ""}${jobPercent.value}%` : ""}` : t("Опишите нужную вам деталь");

  const handleOpenModelParams = () => {
    if (!activeChat || !currentCad?.files.model_params) return;
    setParamsTarget({ conversationId: activeChat, version: currentCad.version, productId: currentCad.params.product_id ?? 'engine_assembly' });
  };

  // Реальные CAD-версии диалога, возвращаемые backend.
  const cadModalModels = useMemo(() => {
    const items = mergeCadVersions(modelsPopoverChatId, modalCadVersionsData?.items ?? [], Object.values(cadResults).map((item) => item.cad));
    return items.map((item): CadVersionModel => ({ cad: item, id: item.id, conversationId: item.conversation_id, version: item.version, createdAt: item.created_at, hasStl: Boolean(item.files.stl), hasStep: Boolean(item.files.step), has3mf: Boolean(item.files.three_mf) || Boolean(item.formats?.includes("3mf")), hasModelParams: Boolean(item.files.model_params) }));
  }, [modelsPopoverChatId, modalCadVersionsData?.items, cadResults]);

  const retryCad = async () => {
    if (!activeJob || readingCad) return;
    const id = activeJob.jobId;
    setReadingCad(true);
    try {
      await refetchJob().unwrap();
      setJobFailure(null);
      setActiveJob((current) => current?.jobId === id ? { ...current, paused: false } : current);
    } catch {
      setJobFailure({ conversationId: activeJob.conversationId, message: t('Не удалось обновить CAD-задачу. Повторите чтение, когда восстановится связь.') });
    } finally { setReadingCad(false); }
  };

  const timeline = useMemo(() => {
    const events: ({ key: string; time: number; order: number } & ({ type: 'message'; message: Message } | { type: 'cad'; cad: typeof cadVersions[number] }))[] = messages.map((message, index) => ({ key: `message-${message.id}`, type: 'message', message, time: new Date(message.created_at).getTime() || 0, order: index * 2 }));
    for (const cad of cadVersions) {
      const index = messages.findIndex((message) => message.cad_state_id === cad.id || message.id === cad.message_id);
      events.push({ key: `cad-${cadKey(cad)}`, type: 'cad', cad,
        time: new Date(index >= 0 ? messages[index].created_at : cad.created_at).getTime() || 0,
        order: index >= 0 ? index * 2 + 1 : messages.length * 2 });
    }
    return events.sort((a, b) => a.time - b.time || a.order - b.order);
  }, [messages, cadVersions]);
  const answers = useMemo(() => railAnswers(messages), [messages]);

  useLayoutEffect(() => {
    const list = chatListRef.current;
    if (!list) return;
    const switched = previousChat.current !== activeChat;
    previousChat.current = activeChat;
    if (switched) followMessages.current = true;
    if (messages.length === 0 && !optimisticMessage && !currentCad) {
      list.scrollTop = 0;
    } else if (followMessages.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [activeChat, timeline, optimisticMessage, isWaitingForMessage, messages.length, currentCad]);

  // Прокрутка к версии CAD из уведомления — один раз, когда карточка появилась
  const scrolledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!scrollVersion || !activeChat) return;
    const key = `${deepSearch}|${scrollVersion}`;
    if (scrolledFor.current === key) return;
    const card = chatListRef.current?.querySelector(`[data-cad-version="${CSS.escape(scrollVersion)}"]`);
    if (!card) return;
    scrolledFor.current = key;
    followMessages.current = false;
    card.scrollIntoView({ block: "center" });
  }, [scrollVersion, activeChat, deepSearch, timeline]);

  // Файл модели ответа: версия по cad_state_id (текущая или из списка версий), иначе по message_id; скачивание —
  // общая очередь cadDownload (ход, защита от второго нажатия, ошибка с «Повторить»)
  const messageCadTarget = (message: Message): CadTarget | null => {
    if (!activeChat) return null;
    let version: number | undefined;
    if (message.cad_state_id && conversationsIdData?.current_cad?.id === message.cad_state_id) version = conversationsIdData.current_cad.version;
    if (!version) version = cadVersionsData?.items?.find((item) => item.id === message.cad_state_id)?.version
      ?? cadVersionsData?.items?.find((item) => item.message_id === message.id)?.version;
    if (!version) return null;
    return { conversationId: message.conversation_id || activeChat, version, format: "stl", fileName: `model-v${version}.stl` };
  };

  const activeChatTitle = listedChats.find((chat) => chat.id === activeChat)?.title;
  const centered = "px-[max(1rem,calc((100%_-_760px)/2))] lg:px-[max(1.75rem,calc((100%_-_760px)/2))]"; // от lg слева место под риски ScrollRail
  // T177: читатель КОМПАС и PDF включается флагом сборки VITE_ENABLE_KOMPAS_LAB (test и prod), без привязки к домену
  // T183: гостю значок папки (читатель документов) не показываем — объекты доступны только в аккаунте
  const showLocalReader = Boolean(LocalDocumentReader) && Boolean(token);
  // Кнопок модели (Фабрика, Моделплейс, Студия) в шапке Лаборатории нет на всех ширинах (Игорь, 15.12):
  // место отдано названию объекта; Фабрика и публикация — из «Моих объектов» и карточек
  // T169: вернуть закрытую «Спецификацию» на компьютере; на телефоне — вкладка «Спецификация»
  const headerActions = !specOpen && !showEmptyChatsState
    ? <button ref={specReopenRef} type="button" onClick={openSpec} className="hidden rounded-full bg-panel-2 px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-line hover:bg-panel-3 lg:block">{t("Спецификация")}</button>
    : undefined;

  const chatsSection = (
    <ul className="space-y-0.5">
      {conversationsLoading && <li className="px-2.5 py-1.5 text-[13px] text-muted">{t("Загрузка чатов...")}</li>}
      {conversationsError && <li className="px-2.5 py-1.5 text-[13px] text-danger">{t("Ошибка загрузки чатов")}</li>}
      {listedChats.map((item) => (
        <ChatItem
          key={item.id}
          item={item}
          activeChat={activeChat}
          setActiveChat={handleSelectChat}
          onDeleteClick={sharedId === item.id ? undefined : () => setChatToDelete(item)}
          onModelsClick={(anchor) => { setModelsAnchorTop(anchor.getBoundingClientRect().top); setModelsPopoverChatId(item.id); }}
        />
      ))}
    </ul>
  );

  return (
    <Layout
      title={activeChatTitle || t("Лаборатория")}
      actions={showLocalReader ? (
        <>
          {LocalDocumentReader && <Suspense fallback={null}><LocalDocumentReader /></Suspense>}
          {headerActions}
        </>
      ) : headerActions}
      onNewChat={() => setIsModalCreate(true)}
      chatsSection={token ? chatsSection : undefined}
      mobileOpen={isSidebarOpen}
      onMobileOpenChange={setIsSidebarOpen}
      overlayHeader={showEmptyChatsState}
    >
      {showEmptyChatsState ? (
        <DropZone onFiles={onAttachFiles} disabled={!attachments.enabled} className={`@container flex flex-1 flex-col items-center px-6 pb-24 ${HEADER_CLEAR} text-center`}>
          <h1 data-hero-center className={`${HERO_CENTER_CLEAR} text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[44px]`}>{t("Генеративное проектирование сложных систем")}</h1>
          <p className="mt-3 text-base text-muted sm:text-lg">{t("Опишите деталь и получите готовый STL-файл")}</p>
          {notFound && <p role="status" data-testid="lab-not-found" className="mt-6 rounded-2xl bg-warning-soft px-4 py-2.5 text-sm text-ink">{t("Объект не найден")}</p>}
          {/* T183: гостю фраза про чаты не нужна — у него нет списка проектов */}
          {token && !hasChats && <p className="mt-8 max-w-md text-sm leading-relaxed text-ink-2">{t("У вас пока нет объектов, создайте новый и начните генерировать!")}</p>}
          {/* «Новый объект» и «Приложить файл» в один ряд, на телефоне — друг под другом (замечание дизайнера 22.12) */}
          <div data-testid="lab-start-actions" className={`${token && !hasChats ? "mt-5" : "mt-8"} flex flex-col items-center gap-3 sm:flex-row sm:justify-center`}>
          <button type="button" onClick={() => setIsModalCreate(true)} data-testid="lab-start-new" className={`flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active`}>
            <Plus className="h-4 w-4" />
            {t("Новый объект")}
          </button>
          {/* T184: скрепка видна и гостю — по клику окно входа; в аккаунте объект создаётся под файл */}
          {attachments.enabled && (
            <AttachButton accept={attachments.accept} onFiles={onAttachFiles} limit={attachments.limit} label={t("Приложить файл")}
              className="flex items-center gap-2 rounded-full bg-card px-5 py-2.5 text-sm font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent" />
          )}
          </div>
          {attachments.enabled && <p className="mt-3 max-w-md text-xs text-muted">{t("Расчётная записка, таблица, чертёж PDF или модель STEP — до {size}", { size: formatSize(attachments.limit) })}</p>}
          {/* Файл не принят — объект не создан (или удалён), ошибка видна здесь */}
          {attachments.enabled && attachments.localFor(null).length > 0 && (
            <div data-empty-uploads className="mt-4 w-full max-w-md text-left">{renderLocalUploads(attachments.localFor(null))}</div>
          )}
        </DropZone>
      ) : (
        <>
          <div className="shrink-0 px-4 pb-2 lg:hidden">
            <div role="tablist" aria-label={t("Режим Лаборатории")} className="grid grid-cols-2 gap-1 rounded-full bg-panel-2 p-1 ring-1 ring-line">
              {([["dialog", t("Диалог")], ["spec", t("Спецификация")]] as const).map(([id, label]) => (
                <button key={id} ref={id === "spec" ? specTabRef : undefined} type="button" role="tab" aria-selected={mobileView === id} onClick={() => { setMobileView(id); setSpecOpen(true); }}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${mobileView === id ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {(viewOnly || sharedEdit) && (
            <p role="note" data-testid="shared-object-note" data-access={openDetail?.access} className={`shrink-0 pb-2 ${centered}`}>
              <span className="flex items-start gap-2 rounded-xl bg-panel px-3 py-2 text-[13px] leading-snug text-ink-2 ring-1 ring-line">
                {viewOnly ? <Eye className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} /> : <Users className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />}
                <span>{viewOnly ? t("Объект другого участника проекта. Открыт только для чтения.") : t("Объект другого участника проекта. Генерации и кредиты списываются с вашего аккаунта.")}</span>
              </span>
            </p>
          )}
          <div className="flex min-h-0 flex-1">
          <DropZone onFiles={onAttachFiles} disabled={!attachments.enabled || viewOnly || sharedEdit} className={`min-h-0 min-w-0 flex-1 flex-col ${mobileView === "spec" ? "hidden lg:flex" : "flex"}`}>
          {(messages.length > 0 || currentCad) && selection.product && <div className={`shrink-0 pb-2 ${centered}`}><CatalogHints product={selection.product} engine={capabilities.data?.products.find((item) => item.id === 'engine_assembly')} /></div>}
          <div className="relative flex min-h-0 flex-1 flex-col">
          <ScrollRail target={chatListRef} controls="lab-chat-list" answers={answers} />
          <SelectionActions target={chatListRef} onQuote={isInputDisabled ? undefined : (quote) => prefillInput(quote + input)} />
          <ul id="lab-chat-list" ref={chatListRef} onScroll={(event) => {
            const list = event.currentTarget;
            followMessages.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
          }} className={`thin-scroll ${answers.length ? "rail-scroll" : ""} flex min-h-0 flex-1 flex-col overflow-y-auto pb-4 pt-2 [&>*]:shrink-0 ${centered}`}>
            {messages.length === 0 && !currentCad && <>
              {/* Шапка в открытом чате над контентом (overlayHeader=false), список даёт pt-2 — у заголовка на 8 px меньше: h1 сразу под шапкой */}
              <li className={`mb-8 -mt-2 ${PAGE_HERO_TOP} text-center`}>
                <h1 className="text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[44px]">{t("Генеративное проектирование сложных систем")}</h1>
                <p className="mt-2 text-[15px] text-muted sm:text-lg">{t("Опишите деталь и получите готовый STL-файл")}</p>
              </li>
              <CatalogWelcome
                products={capabilities.data?.products} product={selection.product}
                canChoose={selection.canChoose && !dialog.busy && !viewOnly} loading={capabilities.isLoading || selection.loading}
                error={capabilities.isError} onChoose={selection.choose} onRetry={() => void capabilities.refetch()}
              />
            </>}
            <MathScope texts={timeline.map((event) => (event.type === 'cad' ? null : event.message.content))}>
            {timeline.map((event, index) => event.type === 'cad' ? (
              <li key={event.key} data-cad-version={event.cad.version} className="mb-4 w-full"><CadResultCard presentation={presentationFor(event.cad)} products={capabilities.data?.products} conversationId={activeChat || undefined} latest={event.cad.version === currentCad?.version} onView={event.cad.files.stl ? () => setViewTarget({ conversationId: event.cad.conversation_id || activeChat || "", version: event.cad.version }) : undefined} /></li>
            ) : attachments.enabled && event.message.attachment ? (
              <Suspense key={event.key} fallback={null}>
                <AttachmentFromServer message={event.message} view={attachments.viewFor(event.message.id, event.message.attachment.file_id)}
                  conversationId={activeChat} draftRevision={specDraft?.revision} limit={attachments.limit} />
              </Suspense>
            ) : lastAssistantMessage?.id === event.message.id && !lastAssistantMessage.content.trim() ? null
              : attachments.enabled && isReadingStub(event.message, timeline[index - 1]) ? null : (
              <MessageItem key={event.key} message={lastAssistantMessage?.id === event.message.id ? lastAssistantMessage : event.message} knowledge={dialog.knowledge[event.message.id]} clarify={event.message.id === lastAssistantId ? clarifyWithActions : undefined} onRetryKnowledge={event.message.id === lastAssistantId ? () => void handleSpecClarify(KNOWLEDGE_RETRY) : undefined} retryDisabled={isInputBusy || dialog.busy} onFixParams={openSpecToFix} cadDownload={studio.canDownload && !viewOnly ? messageCadTarget(event.message) : undefined} canDownload={studio.canDownload} onSend={event.message.id === lastAssistantId ? handleSpecClarify : undefined} />
            ))}
            </MathScope>
            {confirmCard && (
              <Suspense fallback={null}>
                <ConfirmCard
                  key={`${activeChat}:${confirmCard.revision}`}
                  card={confirmCard} product={specDraft?.product_id ?? selection.product?.id}
                  busy={isInputBusy || dialog.busy} launching={dialog.isConfirming}
                  onLaunch={() => specDraft && handleSpecLaunch(specDraft)} onFix={handleCardFix}
                  pairCheck={specDraft?.pair_check} onApplyAlternative={handleSpecClarify}
                  launchEstimate={launchEstimate} conversationId={activeChat}
                />
              </Suspense>
            )}
            {renderLocalUploads(attachments.localFor(activeChat))}
            {/* Файлы, под которые объект не создан или удалён после ошибки */}
            {activeChat && renderLocalUploads(attachments.localFor(null))}
            {optimisticMessage?.conversation_id === activeChat && (
              <MessageItem message={optimisticMessage} />
            )}

            <FemReports fem={fem} conversationId={activeChat} />
            {isWaitingForMessage && <LoadingMessage conversationId={activeChat} requestId={dialog.pendingRequestId} />}
            {activeJob?.conversationId === activeChat && <CadJobCard job={jobData} percent={jobPercent} paused={Boolean(activeJob.paused)} slow={jobSlow} error={jobFailure?.conversationId === activeChat ? jobFailure.message : undefined} reading={readingCad} onRetry={() => void retryCad()} />}
            {dialog.notice && <li role="status" className="mb-4 rounded-2xl bg-panel px-4 py-3 text-sm text-ink-2">{dialog.notice}</li>}
            {dialog.failures.filter(({ turn }) => turn.request.request_id !== dialog.prompt?.requestId).map(({ turn, message, retryable, gate }) => gate ? (
              <AccessSlot key={turn.request.request_id} ui="note" gate={gate} />
            ) : (
              <li key={turn.request.request_id} role="alert" className="mb-4 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
                <p>{message}</p>
                {retryable && <button type="button" disabled={isInputBusy} onClick={() => dialog.retry(turn.request.request_id)} className="mt-2 rounded-full bg-card px-4 py-1.5 text-ink ring-1 ring-danger/30 transition-colors hover:bg-danger/20 disabled:opacity-40">{t("Повторить")}</button>}
              </li>
            ))}

            {/* T207: та же ошибка уже пришла сообщением в чате (generation_failure) — второй блок не нужен */}
            {jobFailure?.conversationId === activeChat && !activeJob && !messages[messages.length - 1]?.generation_failure && (
              <ErrorMessage message={jobFailure.message} onFix={openSpecToFix} fixDisabled={isInputBusy} />
            )}
          </ul>
          </div>

          <div className={`relative shrink-0 pb-4 lg:pb-6 ${centered}`}>
            {dialog.prompt && (!isInputBusy || dialog.isConfirming) && (
              <GenerateModal
                key={activeChat}
                isSubmitting={dialog.isConfirming}
                error={dialog.promptError}
                draft={dialog.prompt.draft}
                notice={dialog.prompt.notice}
                retryLabel={dialog.promptHasFailed && dialog.promptCanRetry}
                canConfirm={Boolean(dialog.prompt.draft.ready_to_generate) && (!dialog.promptHasFailed || dialog.promptCanRetry)}
                onCancel={dialog.dismiss}
                onConfirm={handleGenerate}
              />
            )}
            {/* T132: счётчик пробных диалогов гостя, плашка тарифа FREE, предупреждение о расходе лимита (ленивый чанк) */}
            <AccessSlot ui="bar" usage={dialog.usage} />
            <InputSendLine
              value={input}
              placeholder={inputPlaceholder}
              onChange={setInput}
              onAssistantSubmit={handleAssistantSubmit}
              isAssistantDisabled={
                isInputBusy || !activeChat || !selection.canEnter || !input.trim()
              }
              isInputDisabled={isInputDisabled}
              needsAssistantPrompt={messages.length === 0}
              canViewModelParams={Boolean(currentCad?.files.model_params)}
              canStartFem={fem.canStart && !viewOnly}
              showFem={fem.visible && !viewOnly}
              femDisabledReason={fem.reason}
              isStartingFem={fem.starting}
              onStartFem={() => void fem.start()}
              onOpenModelParams={handleOpenModelParams}
              attach={attachments.enabled && !viewOnly && !sharedEdit ? <AttachButton accept={attachments.accept} onFiles={onAttachFiles} limit={attachments.limit} disabled={Boolean(token) && (isInputBusy || !selection.canEnter)} /> : undefined}
            />
          </div>
          </DropZone>
          <aside ref={specPanelRef} tabIndex={-1} aria-label={t("Спецификация")}
            onKeyDown={(event) => event.key === "Escape" && closeSpec()}
            className={`relative min-h-0 w-full shrink-0 flex-col lg:mb-4 lg:mr-4 lg:w-[340px] lg:rounded-2xl lg:bg-panel lg:ring-1 lg:ring-line/70 xl:w-[380px] ${mobileView === "spec" ? "flex" : "hidden"} ${specOpen ? "lg:flex" : "lg:hidden"}`}>
            <SpecPanel
              key={activeChat ?? "none"}
              product={selection.product}
              engine={capabilities.data?.products.find((item) => item.id === "engine_assembly")}
              draft={specDraft}
              generation={specGeneration}
              started={specStarted}
              launchedRevision={dialog.launchedRevision}
              latestVersion={currentCad?.version ?? null}
              busy={isInputBusy || !activeChat}
              activeTask={specActiveTask}
              launching={dialog.isConfirming}
              notice={dialog.prompt?.notice}
              error={dialog.promptError}
              onLaunch={handleSpecLaunch}
              onClarify={handleSpecClarify}
              onClose={closeSpec}
              conversationId={activeChat}
              launchEstimate={launchEstimate}
            />
          </aside>
          </div>
        </>
      )}

      {paramsTarget && <Suspense fallback={null}><ModelParamsViewer key={`${paramsTarget.conversationId}:${paramsTarget.version}`} {...paramsTarget} products={capabilities.data?.products} onClose={() => setParamsTarget(null)} /></Suspense>}

      {reportPresentation && <CadReportModal presentation={reportPresentation} products={capabilities.data?.products} onClose={() => setReportPresentation(null)} />}

      {chatToDelete && (
        <DeleteModal
          chat={chatToDelete}
          onCancel={() => setChatToDelete(null)}
          onConfirm={() => {
            handleDeleteChat(chatToDelete);
          }}
        />
      )}

      {isModalCreate && (
        <CreateModal
          value={newChatName}
          onChange={setNewChatName}
          onCancel={handleCancelCreateChat}
          onConfirm={handleCreateChat}
          guest={!token}
        />
      )}

      {modelsPopoverChat && (
        <CadModalList
          models={cadModalModels}
          isLoading={isModalCadVersionsLoading}
          canDownload={studio.canDownload}
          onReport={(model) => { setReportPresentation(presentationFor(model.cad)); setModelsPopoverChatId(null); }}
          onView={(model) => { setViewTarget({ conversationId: model.conversationId, version: model.version }); setModelsPopoverChatId(null); }}
          onClose={() => setModelsPopoverChatId(null)}
          popoverRef={modelsPopoverRef}
          anchorTop={modelsAnchorTop}
          // Вернуть версию может автор диалога и участник, которому открыто редактирование (остальным сервер отвечает 404) — ревью #270; user_id диалога приходит с «u:», а id в /users/me без него
          canRestore={Boolean(token && (sameUserId(modelsPopoverChat?.user_id, authUser?.id) || (sharedEdit && modelsPopoverChat?.id === sharedId)))}
        />
      )}
      {viewTarget && (
        <LazyStudioViewer
          conversationId={viewTarget.conversationId}
          version={viewTarget.version}
          title={(listedChats.find((chat) => chat.id === viewTarget.conversationId)?.title?.trim() || t("Без названия"))}
          onClose={() => setViewTarget(null)}
          canDownload={!viewOnly}
        />
      )}
    </Layout>
  );
}

/** Ответ сервера сразу после вложения — «Читаю файл «имя», это займёт около N минут. Пишите дальше…»
 *  (api/chat_files.py reading_text) или короткое «Читаю файл…»: статус уже в самом сообщении-вложении, второй раз не показываем */
const READING_STUB = /^Читаю файл(?:…|\.{0,3}$| «.*», это займёт )/;
function isReadingStub(message: Message, prev?: { type: string; message?: Message }) {
  return message.role === "assistant" && READING_STUB.test(message.content.trim()) && Boolean(prev?.type !== "cad" && prev?.message?.attachment);
}

/** Сообщение-вложение из GET /conversations/{id}: статус и карточка — по списку вложений диалога */
function AttachmentFromServer({ message, view, conversationId, draftRevision, limit }: {
  message: Message; view: ReturnType<ReturnType<typeof useLabAttachments>["viewFor"]>; conversationId: string | null;
  draftRevision?: number; limit?: number | null;
}) {
  const attachment = message.attachment;
  if (!attachment) return null;
  return (
    <ChatAttachment name={view?.item.file.name ?? attachment.name} size={view?.item.file.size ?? attachment.size} ext={view?.ext ?? attachment.ext}
      phase={view?.phase ?? { kind: "checking" }} fileId={view?.fileId ?? attachment.file_id} projectId={view?.projectId ?? null}
      conversationId={conversationId} draftRevision={draftRevision} limit={limit} />
  );
}
