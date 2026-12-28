import { useState } from "react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { t } from "../../../i18n/i18n";
import { useAuth } from "../../../auth/authStore";
import { useSetListingAuthorNameMutation } from "../../../api/repository/ListingsApi";
import type { Listing } from "../../../types/apiTypes/ListingTypes";
import { LEGAL_MODELPLACE_CONSENT_VERSION } from "../../../constants/legal";
import { AUTHOR_NAME_CONSENT, AUTHOR_NAME_CONSENT_PLAIN, authorNameConsent } from "./authorNameConsent";

/** Legal v2: согласие показывать имя автора в карточке модели на Моделплейсе — включить или отозвать в любой момент,
 *  без повторной проверки. Без согласия в каталоге и карточке — «Автор скрыт». */
export default function AuthorNameToggle({ listing }: { listing: Listing }) {
  const { user } = useAuth();
  const [setName, { isLoading }] = useSetListingAuthorNameMutation();
  const [error, setError] = useState<string | null>(null);
  // Выбранное значение держим, пока оно не придёт в обновлённом списке: иначе после ответа переключатель
  // на мгновение возвращается назад, и быстрый второй щелчок отправляет не то, что видел человек
  const [pending, setPending] = useState<boolean | null>(null);
  if (pending !== null && !isLoading && pending === !!listing.show_author_name) setPending(null);
  const on = pending ?? !!listing.show_author_name;
  const noName = !user?.name?.trim();

  const toggle = async (next: boolean) => {
    setError(null);
    setPending(next);
    try {
      // Включение — согласие на распространение имени текущей редакции; отзыв — без версии
      await setName({ id: listing.id, show_author_name: next, ...(next ? { author_name_consent_version: LEGAL_MODELPLACE_CONSENT_VERSION } : {}) }).unwrap();
    } catch (err) {
      setPending(null);
      const e = err as FetchBaseQueryError | undefined;
      const code = (e?.data as { detail?: { code?: string } } | undefined)?.detail?.code;
      setError(code === "legal_version_outdated" ? t("Текст согласия обновился. Обновите страницу и прочитайте новую редакцию.")
        : e?.status === 404 || e?.status === 405 ? t("Настройка пока не подключена на сервере.") : t("Не удалось сохранить. Попробуйте ещё раз."));
    }
  };

  return (
    <div className="mb-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-line/70" data-testid="author-name-toggle">
      <label className="flex cursor-pointer items-start justify-between gap-3">
        <span className="min-w-0 text-[13px] leading-snug text-ink">
          {authorNameConsent(AUTHOR_NAME_CONSENT)}
          <span className="mt-0.5 block text-xs text-muted">
            {on
              ? noName ? t("В профиле не указано имя — пока его нет, в карточке будет «Автор скрыт».") : t("Имя «{name}» видно всем посетителям Моделплейса.", { name: user?.name?.trim() ?? "" })
              : t("Сейчас в карточке — «Автор скрыт».")}
          </span>
        </span>
        <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={isLoading} onChange={(e) => void toggle(e.target.checked)} aria-label={t(AUTHOR_NAME_CONSENT_PLAIN)} />
        <span aria-hidden className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 ${on ? "bg-accent" : "bg-line-strong"} ${isLoading ? "opacity-60" : ""}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
        </span>
      </label>
      {error && <p role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
