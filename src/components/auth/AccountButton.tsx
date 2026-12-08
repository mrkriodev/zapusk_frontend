import { LogIn } from "lucide-react";
import { t } from "../../i18n/i18n";
import { authStore, useAuth } from "../../auth/authStore";

/** Кнопка «Войти» в шапке; после входа скрывается — аккаунт открывается через «Профиль» */
export default function AccountButton() {
  const { token } = useAuth();
  if (token) return null;
  return (
    <button
      type="button"
      onClick={() => authStore.openDialog("login")}
      aria-label={t("Войти")}
      className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 text-sm font-medium text-ink-2 ring-1 ring-line transition-colors hover:bg-panel-2 hover:text-ink"
    >
      <LogIn className="h-4 w-4" strokeWidth={1.8} />
      <span className="hidden sm:inline">{t("Войти")}</span>
    </button>
  );
}
