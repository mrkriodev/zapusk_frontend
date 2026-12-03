import { useEffect, useState } from "react";
import { Info, ShoppingCart, X } from "lucide-react";
import { errorCode, errorStatus } from "../../../api/repository/ListingsApi";
import { useCreatePurchaseRequestMutation } from "../../../api/repository/ModelplaceApi";
import { fmtPrice, licenseLabel } from "../../../modelplace/catalog";
import { t } from "../../../i18n/i18n";
import type { CatalogCard } from "../../../types/apiTypes/ModelplaceTypes";

const MAX_UNITS = 1_000_000;

const field = "w-full rounded-2xl bg-card px-4 py-3 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60";

/** Окно «Запрос на покупку»: оплаты пока нет — автор получает запрос в уведомлениях. */
export default function PurchaseModal({ card, onClose, onDone }: { card: CatalogCard; onClose: () => void; onDone: () => void }) {
  const [create, { isLoading }] = useCreatePurchaseRequestMutation();
  const personal = card.license === "personal";
  const maxUnits = card.distribution?.max_units ?? null;
  const [units, setUnits] = useState("1");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    const n = Number(units);
    const cap = personal && maxUnits != null ? maxUnits : MAX_UNITS;
    if (!units || !Number.isInteger(n) || n < 1 || n > cap) {
      setError(t("Количество — от 1 до {n} шт.", { n: cap.toLocaleString("ru-RU") }));
      return;
    }
    setError(null);
    try {
      await create({ id: card.id, license: card.license, units: n, comment: comment.trim() }).unwrap();
      onDone();
    } catch (err) {
      const code = errorCode(err);
      const status = errorStatus(err);
      if (status === 401) setError(t("Войдите в аккаунт, чтобы отправить запрос."));
      else if (code === "purchase_exists" || status === 409) setError(t("Вы уже отправили запрос на эту модель. Дождитесь ответа автора."));
      else if (code === "own_listing") setError(t("Это ваша модель — купить её нельзя."));
      else if (code === "invalid_units") setError(t("Количество — от 1 до {n} шт.", { n: (personal && maxUnits != null ? maxUnits : MAX_UNITS).toLocaleString("ru-RU") }));
      else if (code === "invalid_license") setError(t("Эта лицензия для модели недоступна. Обновите страницу."));
      else if (code === "listing_not_found" || status === 404) setError(t("Модель сняли с публикации. Обновите страницу."));
      else if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") setError(t("Нет связи с сервером. Попробуйте ещё раз."));
      else setError(t("Не удалось отправить запрос. Попробуйте ещё раз."));
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onClose} />
      <form role="dialog" aria-modal="true" aria-labelledby="purchase-title" noValidate onSubmit={submit} className="thin-scroll relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
        <button type="button" onClick={onClose} aria-label={t("Закрыть")} className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
          <X className="h-4 w-4" />
        </button>
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-panel-2">
          <ShoppingCart className="h-5 w-5 text-ink" strokeWidth={1.7} />
        </div>
        <h2 id="purchase-title" className="mb-1 text-xl font-medium tracking-tight text-ink">{t("Запрос на покупку")}</h2>
        <p className="mb-5 pr-6 text-sm leading-relaxed text-muted">{card.title}</p>

        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">{t("Лицензия")}</p>
            <p className="text-sm font-medium text-ink">{licenseLabel(card.license)}</p>
          </div>
          <p className="shrink-0 text-lg font-semibold tabular-nums text-ink">{fmtPrice(card.price_rub)}</p>
        </div>

        <label htmlFor="purchase-units" className="mb-2 block text-sm text-muted">{t("Количество изделий, шт.")}</label>
        <input id="purchase-units" type="text" inputMode="numeric" maxLength={7} value={units} onChange={(e) => setUnits(e.target.value.replace(/[^\d]/g, ""))} className={`${field} mb-1`} />
        <p className="mb-4 text-xs text-muted">
          {personal && maxUnits ? t("Личная лицензия — не больше {n} шт.", { n: maxUnits }) : t("Сколько изделий планируете изготовить по этой лицензии.")}
        </p>

        <label htmlFor="purchase-comment" className="mb-2 block text-sm text-muted">{t("Комментарий автору")}</label>
        <textarea id="purchase-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("Для чего нужна модель, сроки, вопросы…")} className={`${field} mb-4 resize-none`} />

        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-accent-soft px-4 py-3 text-xs leading-relaxed text-ink-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.8} />
          <span>{t("Оплата на платформе появится позже — автор получит запрос. Ваши контакты автору не передаются: связь через платформу.")}</span>
        </p>

        {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" onClick={onClose} className="flex-1 rounded-full bg-panel-2 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3">{t("Отмена")}</button>
          <button type="submit" disabled={isLoading} className="flex-1 whitespace-nowrap rounded-full bg-accent-strong px-4 py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-60">
            {isLoading ? t("Отправка…") : t("Отправить запрос")}
          </button>
        </div>
      </form>
    </div>
  );
}
