import { useState } from "react";
import { Store, X } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { LICENSES, type ListingLicense } from "../../../modelplace/listingStore";

export type PublishFormValues = { title: string; description: string; license: ListingLicense; price: number };

type PublishModelModalProps = {
  initialTitle: string;
  version: number;
  error: string | null;
  onCancel: () => void;
  onSubmit: (values: PublishFormValues) => void;
};

const field = "w-full rounded-2xl bg-card px-4 py-3 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60";

export default function PublishModelModal({ initialTitle, version, error, onCancel, onSubmit }: PublishModelModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState("");
  const [license, setLicense] = useState<ListingLicense>("personal");
  const [price, setPrice] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const value = price.trim() === "" ? 0 : Number(price.replace(",", "."));
    if (!cleanTitle) return setFormError(t("Укажите название модели."));
    if (!Number.isFinite(value) || value < 0) return setFormError(t("Цена — число от 0. 0 — бесплатно."));
    setFormError(null);
    onSubmit({ title: cleanTitle, description: description.trim(), license, price: Math.round(value) });
  };

  const shownError = formError ?? error;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/35" onClick={onCancel} />
      <form
        role="dialog"
        aria-labelledby="publish-model-title"
        noValidate
        onSubmit={handleSubmit}
        className="thin-scroll relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl bg-card p-6 shadow-[0_24px_64px_rgb(0_0_0/0.18)]"
      >
        <button type="button" onClick={onCancel} aria-label={t("Закрыть")} className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
          <X className="h-4 w-4" />
        </button>
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-panel-2">
          <Store className="h-5 w-5 text-ink" strokeWidth={1.7} />
        </div>
        <h2 id="publish-model-title" className="mb-1 text-xl font-medium tracking-tight text-ink">{t("Разместить в Моделплейсе")}</h2>
        <p className="mb-5 text-sm leading-relaxed text-muted">
          {t("Версия модели v{version}. Модель появится в каталоге после проверки модератором.", { version })}
        </p>

        <label className="mb-2 block text-sm text-muted" htmlFor="publish-title">{t("Название в каталоге")}</label>
        <input id="publish-title" type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={`${field} mb-4`} />

        <label className="mb-2 block text-sm text-muted" htmlFor="publish-desc">{t("Описание")}</label>
        <textarea
          id="publish-desc"
          value={description}
          maxLength={2000}
          rows={3}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("Назначение, материал, ключевые параметры…")}
          className={`${field} mb-4 resize-none`}
        />

        <fieldset className="mb-4">
          <legend className="mb-2 text-sm text-muted">{t("Лицензия")}</legend>
          <div className="space-y-2">
            {LICENSES.map((item) => (
              <label
                key={item.value}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl px-4 py-3 ring-1 transition-colors ${license === item.value ? "bg-panel-2 ring-accent/60" : "ring-line hover:bg-panel"}`}
              >
                <input type="radio" name="license" value={item.value} checked={license === item.value} onChange={() => setLicense(item.value)} className="mt-1 accent-[var(--color-accent)]" />
                <span>
                  <span className="block text-sm font-medium text-ink">{t(item.label)}</span>
                  <span className="block text-xs text-muted">{t(item.hint)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mb-2 block text-sm text-muted" htmlFor="publish-price">{t("Цена лицензии, ₽")}</label>
        <input
          id="publish-price"
          type="text"
          inputMode="numeric"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder={t("0 — бесплатно")}
          className={`${field} mb-5`}
        />

        {shownError && <p role="alert" className="-mt-2 mb-4 text-sm text-danger">{shownError}</p>}

        <p className="mb-4 text-xs leading-relaxed text-muted">
          {t("Заявка пока сохраняется только в этом браузере: на сервере Моделплейс ещё не поддерживается.")}
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" onClick={onCancel} className="flex-1 rounded-full bg-panel-2 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3">
            {t("Отмена")}
          </button>
          <button type="submit" className="flex-1 whitespace-nowrap rounded-full bg-accent px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover">
            {t("Отправить на проверку")}
          </button>
        </div>
      </form>
    </div>
  );
}
