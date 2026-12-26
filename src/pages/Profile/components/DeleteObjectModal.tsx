import { Trash2 } from "lucide-react";
import { t } from "../../../i18n/i18n";
import ConfirmDialog from "../../../components/ConfirmDialog";

type DeleteObjectModalProps = {
  title: string;
  isDeleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function DeleteObjectModal({ title, isDeleting, error, onCancel, onConfirm }: DeleteObjectModalProps) {
  return (
    <ConfirmDialog
      title={t("Удалить объект?")}
      icon={<Trash2 className="h-5 w-5 text-danger" strokeWidth={1.8} />}
      iconBg="bg-danger-soft"
      confirmLabel={t("Удалить")}
      busyLabel={t("Удаление…")}
      busy={isDeleting}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <p>{t("Объект «{title}» будет удалён безвозвратно вместе с моделями и историей чата.", { title })}</p>
    </ConfirmDialog>
  );
}
