import { useEffect, useMemo, useState } from "react";
import { saveIntent } from "../../auth/guard";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Plus, UserRound } from "lucide-react";
import Layout from "../../components/Layout";
import { ACCOUNT_H1, HEADER_CLEAR } from "../../components/pageLayout";
import ModelItem from "./components/ModelItem";
import PasswordBlock from "./components/PasswordBlock";
import ProfileCard from "./components/ProfileCard";
import DeleteObjectModal from "./components/DeleteObjectModal";
import LazyStudioViewer from "../../studio/LazyStudioViewer";
import type { StudioFormat } from "../../studio/formats";
import { useStudioAccess } from "../../studio/access";
import PublishModelModal, { STEP_REQUIRED_TEXT, type PublishFormValues } from "./components/PublishModelModal";
import NotificationsLink from "./components/NotificationsLink";
import CreditsBlock from "./components/CreditsBlock";
import { clearPublishIntent, peekPublishIntent, rememberPublishIntent } from "../../modelplace/listingStore";
import { latestByConversation } from "../../modelplace/listingStatus";
import {
  errorCode,
  errorStatus,
  useCreateListingMutation,
  useGetMyListingsQuery,
  useUpdateListingMutation,
  useWithdrawListingMutation,
} from "../../api/repository/ListingsApi";
import type { Listing } from "../../types/apiTypes/ListingTypes";
import { authStore, useAuth } from "../../auth/authStore";
import { useDeleteConversationMutation, useGetConversationsQuery } from "../../api/repository/ConversationsApi";
import { useLazyDownloadCadFileQuery } from "../../api/repository/CadApi";
import type { Conversation } from "../../types/apiTypes/ConversationTypes";
import { getLang, t } from "../../i18n/i18n";
import { PROJECTS } from "../../config/features";
import AddToProjectModal from "../../projects/AddToProjectModal";
import { useFactoryHandoffMutation, useLazyDownloadExportPackageQuery } from "../../exportPackage/api";
import { acceptHandoffUrl, exportError, handoffErrorText, isFeatureOff, packageErrorText, rememberHandoff, serverNote, useExportPackageEnabled, type ErrorText } from "../../exportPackage/support";
import ResearchConfirmModal from "../../exportPackage/ResearchConfirmModal";
import MyProjectObjects from "../../projects/MyProjectObjects";

const saveBlob = (blob: Blob, fileName: string) => {
  const fileUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = fileUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(fileUrl);
};

/** T180: профиль — только в аккаунте. Гостю — окно «Зарегистрируйтесь или войдите», после входа он вернётся сюда */
export default function Profile() {
  const { token } = useAuth();
  return token ? <AccountProfile /> : <GuestProfile />;
}

function GuestProfile() {
  const ask = (mode: "login" | "register") => {
    saveIntent("profile", null, "/profile");
    authStore.openDialog(mode, "profile");
  };
  useEffect(() => {
    saveIntent("profile", null, "/profile");
    authStore.openDialog("register", "profile");
  }, []);
  return (
    <Layout title={t("Профиль")} liftContent={false}>
      <div data-testid="profile-guest" className={`mx-auto mt-10 flex max-w-md ${HEADER_CLEAR} flex-col items-center px-4 text-center`}>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><UserRound className="h-6 w-6" strokeWidth={1.6} /></span>
        <p className="mt-4 text-lg font-medium text-ink">{t("Зарегистрируйтесь или войдите")}</p>
        <p className="mt-1 text-sm text-muted">{t("Профиль, объекты и настройки доступны в аккаунте. Регистрация бесплатная.")}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => ask("register")} className="rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover">{t("Зарегистрироваться")}</button>
          <button type="button" onClick={() => ask("login")} className="rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3">{t("Войти")}</button>
        </div>
      </div>
    </Layout>
  );
}

function AccountProfile() {
  const navigate = useNavigate();
  // Объекты пользователя — это его диалоги в Лаборатории (GET /conversations)
  const { data, isLoading, isError, refetch } = useGetConversationsQuery({ limit: 100, offset: 0 });
  const objects = data?.items ?? [];
  const total = data?.total ?? objects.length;

  const [deleteConversation, { isLoading: isDeleting }] = useDeleteConversationMutation();
  const [toDelete, setToDelete] = useState<Conversation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [downloadCadFile] = useLazyDownloadCadFileQuery();
  const access = useStudioAccess();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [toView, setToView] = useState<Conversation | null>(null);
  const [toProject, setToProject] = useState<Conversation | null>(null);
  const { token } = useAuth();
  const location = useLocation();
  // Заявки в Моделплейс — только у вошедшего пользователя
  const { data: listingItems } = useGetMyListingsQuery(getLang(), { skip: !token });
  const listings = useMemo(() => latestByConversation(listingItems ?? []), [listingItems]);
  const [createListing, { isLoading: creating }] = useCreateListingMutation();
  const [updateListing, { isLoading: updating }] = useUpdateListingMutation();
  const [withdrawListing] = useWithdrawListingMutation();
  const [toPublish, setToPublish] = useState<{ item: Conversation; listing: Listing | null } | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [busyListing, setBusyListing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Без входа нажали «Разместить»: после входа снова открываем окно размещения для этого объекта
  const [intentId, setIntentId] = useState<string | null>(() => peekPublishIntent());
  const intentItem = token && intentId && listingItems ? objects.find((o) => o.id === intentId && o.current_version != null) : undefined;
  const publishTarget = toPublish ?? (intentItem && !listings[intentItem.id] ? { item: intentItem, listing: null } : null);
  const closePublish = () => {
    setToPublish(null);
    setIntentId(null);
    clearPublishIntent();
  };

  // Переход из уведомления: /profile#listing-<id> — прокрутить к карточке объекта
  useEffect(() => {
    const id = location.hash.slice(1);
    if (!id.startsWith("listing-") || !listingItems) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [location.hash, listingItems]);

  const titleOf = (item: Conversation) => item.title?.trim() || t("Без названия");

  const handleOpen = (item: Conversation) => navigate("/lab", { state: { chatId: item.id } });
  // Заказ на производство: переход в Фабрику с выбранным объектом и версией модели
  const handleOrder = (item: Conversation) =>
    navigate(`/factory?object=${encodeURIComponent(item.id)}&version=${item.current_version}`);

  // C6 / T93 (zapusk #253): пакет с паспортом и «Отправить на Фабрику» — при features.export_package.
  // 404 без кода (флаг выключили после загрузки страницы) — кнопки прячем, заказ идёт прежним переходом
  const exportEnabled = useExportPackageEnabled();
  const [exportOff, setExportOff] = useState(false);
  const [downloadPackage] = useLazyDownloadExportPackageQuery();
  const [factoryHandoff] = useFactoryHandoffMutation();
  const [exportBusy, setExportBusy] = useState<{ id: string; kind: "package" | "handoff" } | null>(null);
  const [exportProblem, setExportProblem] = useState<ErrorText | null>(null);
  const [toConfirm, setToConfirm] = useState<{ item: Conversation; notes: string[] } | null>(null);

  const resetMessages = () => { setNotice(null); setActionError(null); setExportProblem(null); };

  const handleDownloadPackage = async (item: Conversation) => {
    if (item.current_version == null) return;
    resetMessages();
    setExportBusy({ id: item.id, kind: "package" });
    try {
      const file = await downloadPackage({ conversationId: item.id, version: item.current_version, lang: getLang() }).unwrap();
      saveBlob(file.blob, file.fileName ?? `zapusk_v${item.current_version}_package.zip`);
    } catch (error) {
      const e = exportError(error);
      if (e.status === 401) authStore.openDialog("login");
      if (isFeatureOff(e)) setExportOff(true);
      setExportProblem(packageErrorText(e));
    } finally {
      setExportBusy(null);
    }
  };

  const sendToFactory = async (item: Conversation, confirmResearch = false) => {
    const version = item.current_version;
    if (version == null) return;
    resetMessages();
    setExportBusy({ id: item.id, kind: "handoff" });
    try {
      const res = await factoryHandoff({ conversationId: item.id, version, confirmResearch, lang: getLang() }).unwrap();
      rememberHandoff(item.id, version, { export: res.export, token: res.handoff_token });
      setToConfirm(null);
      // factory_url целиком: токен из фрагмента #handoff= сверяется и убирается до перехода — в адрес (Метрика, Вебвизор) он не попадает
      navigate(acceptHandoffUrl(res.factory_url));
    } catch (error) {
      const e = exportError(error);
      if (e.code === "research_confirmation_required") {
        const notes = [serverNote(e.research?.message), serverNote(e.message)].filter((n): n is string => !!n);
        setToConfirm({ item, notes: [...new Set(notes)] });
        return;
      }
      setToConfirm(null);
      if (isFeatureOff(e)) {
        setExportOff(true);
        handleOrder(item);
        return;
      }
      // 403 plan_required — экран-ограничение тарифа показывает baseApi (T132), 401 — окно входа (baseApi выходит из аккаунта)
      if (e.status === 403 && e.code === "plan_required") return;
      setExportProblem(handoffErrorText(e));
    } finally {
      setExportBusy(null);
    }
  };

  const handleDownload = async (item: Conversation, format: StudioFormat = "stl") => {
    if (item.current_version == null) return;
    try {
      setDownloadingId(item.id);
      const file = await downloadCadFile({ conversationId: item.id, version: item.current_version, format }).unwrap();
      saveBlob(file.blob, file.fileName ?? `${titleOf(item)}_v${item.current_version}.${format}`);
    } catch (error) {
      console.error("Ошибка скачивания STL:", error);
      // T118: сервер закрыл исходник для FREE (гость или старые данные профиля)
      if ((error as { status?: number })?.status === 403) setActionError(t("Скачивание недоступно на тарифе FREE"));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!toDelete) return;
    try {
      setDeleteError(null);
      await deleteConversation(toDelete.id).unwrap();
      setToDelete(null);
    } catch (error) {
      console.error("Ошибка удаления объекта:", error);
      setDeleteError(t("Не удалось удалить объект. Попробуйте ещё раз."));
    }
  };

  const listingErrorText = (err: unknown) => {
    const code = errorCode(err);
    const status = errorStatus(err);
    if (status === 401) return t("Войдите в аккаунт, чтобы разместить модель.");
    if (code === "listing_exists") return t("На этот объект уже подана заявка.");
    if (code === "step_required") return t(STEP_REQUIRED_TEXT);
    if (code === "model_not_ready") return t("У этой версии ещё нет модели STL. Дождитесь окончания построения.");
    if (code === "conversation_not_found" || code === "version_not_found") return t("Объект или версия модели не найдены. Обновите страницу.");
    if (code === "invalid_title") return t("Название — от 3 до 120 символов.");
    if (code === "invalid_description") return t("Описание — не длиннее 5000 символов.");
    if (code === "invalid_price") return t("Цена — число от 0. 0 — бесплатно.");
    if (code === "invalid_license" || code === "invalid_lang") return t("Проверьте лицензию и язык карточки.");
    if (code === "invalid_status") return t("Статус заявки изменился. Обновите страницу.");
    if (code === "legal_version_outdated") return t("Текст согласия обновился. Обновите страницу и прочитайте новую редакцию.");
    if (code === "account_blocked") return t("Аккаунт заблокирован. Обратитесь в поддержку.");
    if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") return t("Нет связи с сервером. Попробуйте ещё раз.");
    return t("Не удалось отправить заявку. Попробуйте ещё раз.");
  };

  const startPublish = (item: Conversation) => {
    setPublishError(null);
    setNotice(null);
    setActionError(null);
    // Размещение — только из аккаунта: без входа открываем окно входа и возвращаемся после него
    if (!token) {
      rememberPublishIntent(item.id);
      setIntentId(item.id);
      authStore.openDialog("login");
      return;
    }
    setToPublish({ item, listing: null });
  };

  const handlePublish = async (values: PublishFormValues) => {
    if (!publishTarget || publishTarget.item.current_version == null) return;
    const { item, listing } = publishTarget;
    try {
      setPublishError(null);
      if (listing) await updateListing({ id: listing.id, version: item.current_version ?? undefined, ...values }).unwrap();
      else await createListing({ conversation_id: item.id, version: item.current_version!, ...values }).unwrap();
      closePublish();
      setNotice(
        listing
          ? t("Исправленная заявка «{title}» отправлена на проверку.", { title: values.title })
          : t("Модель «{title}» отправлена на проверку. После проверки она появится в Моделплейсе.", { title: values.title }),
      );
    } catch (error) {
      console.error("Ошибка отправки заявки:", error);
      setPublishError(listingErrorText(error));
    }
  };

  const handleWithdraw = async (item: Conversation, listing: Listing) => {
    setNotice(null);
    setActionError(null);
    try {
      setBusyListing(listing.id);
      await withdrawListing(listing.id).unwrap();
      setNotice(
        listing.published
          ? t("Правка «{title}» отозвана. В каталоге остаётся опубликованная версия.", { title: titleOf(item) })
          : t("Заявка на размещение «{title}» отозвана.", { title: titleOf(item) }),
      );
    } catch (error) {
      console.error("Ошибка отзыва заявки:", error);
      setActionError(listingErrorText(error));
    } finally {
      setBusyListing(null);
    }
  };

  return (
    <Layout liftContent={false}>
      <div className={`thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-8 lg:px-6 ${HEADER_CLEAR}`}>
        <div className="mx-auto max-w-6xl">
          <h1 className={`${ACCOUNT_H1} mb-6`}>{t("Мои объекты")}</h1>
          <ProfileCard total={total} isLoading={isLoading} />
          <PasswordBlock />
          {token && <CreditsBlock />}

          {token && <NotificationsLink />}

          <h2 className="mb-4 mt-8 text-lg font-medium tracking-tight text-ink sm:text-xl">
            {t("Мои объекты")}
          </h2>

          {notice && (
            <p role="status" className="mb-4 rounded-2xl bg-success-soft px-4 py-3 text-sm text-success">{notice}</p>
          )}
          {actionError && (
            <p role="alert" className="mb-4 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">{actionError}</p>
          )}
          {exportProblem && (
            <div role="alert" className="mb-4 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
              <p>{exportProblem.text}{exportProblem.plan && <>{" "}<Link to="/account/plan" className="font-medium underline">{t("Тарифный план")}</Link></>}</p>
              {exportProblem.note && <p className="mt-1 text-ink-2">{exportProblem.note}</p>}
            </div>
          )}

          {isLoading && <p className="text-sm text-muted">{t("Загрузка объектов…")}</p>}

          {isError && (
            <div role="alert" className="flex items-center gap-3 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
              {t("Не удалось загрузить объекты.")}
              <button type="button" onClick={() => refetch()} className="rounded-full bg-card px-3 py-1 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
            </div>
          )}

          {!isLoading && !isError && objects.length === 0 && (
            <div className="flex flex-col items-center rounded-2xl bg-panel p-8 text-center ring-1 ring-line/70">
              <p className="text-sm text-ink-2">{t("У вас пока нет объектов.")}</p>
              <button
                type="button"
                onClick={() => navigate("/lab", { state: { openCreate: true } })}
                className="mt-4 flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active"
              >
                <Plus className="h-4 w-4" />
                {t("Новый объект")}
              </button>
            </div>
          )}

          {objects.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {objects.map((item) => (
                <ModelItem
                  key={item.id}
                  model={item}
                  isDownloading={downloadingId === item.id}
                  onOpen={handleOpen}
                  onDownload={access.canDownload ? (target) => void handleDownload(target) : undefined}
                  onPurchasedDownload={(target, format) => void handleDownload(target, format as StudioFormat)}
                  onDelete={(target) => { setDeleteError(null); setToDelete(target); }}
                  listing={listings[item.id] ?? null}
                  listingBusy={busyListing === listings[item.id]?.id}
                  onPublish={startPublish}
                  onEditListing={(target, listing) => { setPublishError(null); setNotice(null); setActionError(null); setToPublish({ item: target, listing }); }}
                  onWithdraw={(target, listing) => void handleWithdraw(target, listing)}
                  onView={setToView}
                  onOrder={handleOrder}
                  exportActions={exportEnabled && !exportOff ? {
                    onDownloadPackage: access.canDownload ? (target) => void handleDownloadPackage(target) : undefined,
                    onSendToFactory: (target) => void sendToFactory(target),
                    busy: exportBusy?.id === item.id ? exportBusy.kind : null,
                  } : undefined}
                  onAddToProject={PROJECTS && token ? setToProject : undefined}
                />
              ))}
            </div>
          )}

          {PROJECTS && token && <MyProjectObjects />}
        </div>
      </div>

      {toDelete && (
        <DeleteObjectModal
          title={titleOf(toDelete)}
          isDeleting={isDeleting}
          error={deleteError}
          onCancel={() => setToDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {toConfirm && (
        <ResearchConfirmModal
          title={titleOf(toConfirm.item)}
          notes={toConfirm.notes}
          busy={exportBusy?.kind === "handoff"}
          onCancel={() => setToConfirm(null)}
          onConfirm={() => void sendToFactory(toConfirm.item, true)}
        />
      )}

      {toProject && <AddToProjectModal object={toProject} onClose={() => setToProject(null)} />}

      {toView && toView.current_version != null && (
        <LazyStudioViewer
          conversationId={toView.id}
          version={toView.current_version}
          title={titleOf(toView)}
          onClose={() => setToView(null)}
          onDownload={(format) => void handleDownload(toView, format)}
        />
      )}

      {publishTarget && publishTarget.item.current_version != null && (
        <PublishModelModal
          key={`${publishTarget.item.id}-${publishTarget.listing?.id ?? "new"}`}
          initialTitle={titleOf(publishTarget.item)}
          conversationId={publishTarget.item.id}
          version={publishTarget.item.current_version}
          mode={publishTarget.listing ? "edit" : "create"}
          initial={publishTarget.listing ? { ...publishTarget.listing.current, show_author_name: publishTarget.listing.show_author_name ?? false } : undefined}
          fieldComments={publishTarget.listing?.last_decision?.field_comments}
          busy={creating || updating}
          error={publishError}
          onCancel={closePublish}
          onSubmit={handlePublish}
        />
      )}
    </Layout>
  );
}
