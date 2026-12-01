import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import Layout from "../../components/Layout";
import ModelItem from "./components/ModelItem";
import ProfileCard from "./components/ProfileCard";
import DeleteObjectModal from "./components/DeleteObjectModal";
import LazyStlViewer from "../../viewer/LazyStlViewer";
import PublishModelModal, { type PublishFormValues } from "./components/PublishModelModal";
import { submitListing, useListings, withdrawListing } from "../../modelplace/listingStore";
import { useDeleteConversationMutation, useGetConversationsQuery } from "../../api/repository/ConversationsApi";
import { useLazyDownloadCadFileQuery } from "../../api/repository/CadApi";
import type { Conversation } from "../../types/apiTypes/ConversationTypes";
import { t } from "../../i18n/i18n";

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

export default function Profile() {
  const navigate = useNavigate();
  // Объекты пользователя — это его диалоги в Лаборатории (GET /conversations)
  const { data, isLoading, isError, refetch } = useGetConversationsQuery({ limit: 100, offset: 0 });
  const objects = data?.items ?? [];
  const total = data?.total ?? objects.length;

  const [deleteConversation, { isLoading: isDeleting }] = useDeleteConversationMutation();
  const [toDelete, setToDelete] = useState<Conversation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [downloadCadFile] = useLazyDownloadCadFileQuery();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [toView, setToView] = useState<Conversation | null>(null);
  const listings = useListings();
  const [toPublish, setToPublish] = useState<Conversation | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const titleOf = (item: Conversation) => item.title?.trim() || t("Без названия");

  const handleOpen = (item: Conversation) => navigate("/", { state: { chatId: item.id } });
  // Заказ на производство: переход в Фабрику с выбранным объектом и версией модели
  const handleOrder = (item: Conversation) =>
    navigate(`/factory?object=${encodeURIComponent(item.id)}&version=${item.current_version}`);

  const handleDownload = async (item: Conversation) => {
    if (item.current_version == null) return;
    try {
      setDownloadingId(item.id);
      const file = await downloadCadFile({ conversationId: item.id, version: item.current_version, format: "stl" }).unwrap();
      saveBlob(file.blob, file.fileName ?? `${titleOf(item)}_v${item.current_version}.stl`);
    } catch (error) {
      console.error("Ошибка скачивания STL:", error);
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

  const handlePublish = (values: PublishFormValues) => {
    if (!toPublish || toPublish.current_version == null) return;
    try {
      submitListing({ conversationId: toPublish.id, version: toPublish.current_version, ...values });
      setToPublish(null);
      setNotice(t("Модель «{title}» отправлена на проверку. После проверки она появится в Моделплейсе.", { title: values.title }));
    } catch (error) {
      console.error("Ошибка сохранения заявки:", error);
      setPublishError(t("Не удалось сохранить. Попробуйте ещё раз."));
    }
  };

  const handleWithdraw = (item: Conversation) => {
    withdrawListing(item.id);
    setNotice(t("Заявка на размещение «{title}» отозвана.", { title: titleOf(item) }));
  };

  return (
    <Layout title={t("Профиль")}>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-8 lg:px-6">
        <div className="mx-auto max-w-6xl">
          <ProfileCard total={total} isLoading={isLoading} />

          <h2 className="mb-4 mt-8 text-lg font-medium tracking-tight text-ink sm:text-xl">
            {t("Ваши объекты")}
          </h2>

          {notice && (
            <p role="status" className="mb-4 rounded-2xl bg-success-soft px-4 py-3 text-sm text-success">{notice}</p>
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
                onClick={() => navigate("/", { state: { openCreate: true } })}
                className="mt-4 flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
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
                  onDownload={handleDownload}
                  onDelete={(target) => { setDeleteError(null); setToDelete(target); }}
                  isListed={Boolean(listings[item.id])}
                  onPublish={(target) => { setPublishError(null); setNotice(null); setToPublish(target); }}
                  onWithdraw={handleWithdraw}
                  onView={setToView}
                  onOrder={handleOrder}
                />
              ))}
            </div>
          )}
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

      {toView && toView.current_version != null && (
        <LazyStlViewer
          conversationId={toView.id}
          version={toView.current_version}
          title={titleOf(toView)}
          onClose={() => setToView(null)}
          onDownload={() => void handleDownload(toView)}
        />
      )}

      {toPublish && toPublish.current_version != null && (
        <PublishModelModal
          initialTitle={titleOf(toPublish)}
          version={toPublish.current_version}
          error={publishError}
          onCancel={() => setToPublish(null)}
          onSubmit={handlePublish}
        />
      )}
    </Layout>
  );
}
