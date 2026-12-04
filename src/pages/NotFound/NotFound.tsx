import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import Layout from "../../components/Layout";
import { t } from "../../i18n/i18n";

/** Неизвестный адрес: вместо пустой страницы — понятное сообщение и путь назад. */
export default function NotFound() {
  return (
    // T137: h1 «Страница не найдена» стоит сразу под шапкой — в шапке название не повторяем
    <Layout>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-xl pb-8 pt-10 text-center sm:pt-16">
          <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink">
            <Compass className="h-6 w-6" strokeWidth={1.6} />
          </span>
          <p className="text-sm font-medium tabular-nums text-muted">404</p>
          <h1 className="mt-1 text-[28px] font-medium leading-tight tracking-tight text-ink sm:text-[40px]">{t("Страница не найдена")}</h1>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">{t("Возможно, ссылка устарела или в адресе опечатка.")}</p>
          <Link to="/" className="mt-6 inline-flex items-center rounded-full bg-accent-strong px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-accent-strong-hover active:bg-accent-strong-active">
            {t("На главную")}
          </Link>
        </div>
      </main>
    </Layout>
  );
}
