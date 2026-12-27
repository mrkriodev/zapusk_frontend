import { Trash2 } from "lucide-react";
import type { DeleteModalProps } from "../../../../../types/UITypes/creatingTypes";
import { t } from "../../../../../i18n/i18n";
import ConfirmDialog from "../../../../../components/ConfirmDialog";

export default function DeleteModal({ chat, onCancel, onConfirm }: DeleteModalProps) {
  return (
    <ConfirmDialog
      title={t("Удалить чат?")}
      icon={<Trash2 className="h-5 w-5 text-danger" strokeWidth={1.8} />}
      iconBg="bg-danger-soft"
      confirmLabel={t("Удалить")}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <p>{t("Чат «{title}» будет удалён безвозвратно.", { title: chat?.title ?? "" })}</p>
    </ConfirmDialog>
  );
}
