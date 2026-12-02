import { useState } from "react";
import { Factory, LogIn } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { t } from "../../i18n/i18n";
import { errorDetail, useAcceptInviteMutation, useGetInviteQuery } from "../../api/repository/FactoryApi";
import { ROLE_HINT, ROLE_LABEL, factoryErrorText } from "./factory";
import { fmtDate } from "./util";
import { Btn, Notice } from "./ui";

/** Принятие приглашения в организацию: /factory/vendor/invite?token=fi_… */
export default function FactoryInvite() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { data, error, isLoading } = useGetInviteQuery(token, { skip: !user || !token });
  const [accept, a] = useAcceptInviteMutation();
  const [err, setErr] = useState<string | null>(null);

  let body;
  if (!token) body = <Notice tone="danger">{factoryErrorText("invite_not_found")}</Notice>;
  else if (!user)
    body = (
      <div className="text-center">
        <p className="text-[15px] text-muted">{t("Войдите с той почтой, на которую пришло приглашение.")}</p>
        <Btn variant="primary" className="mt-5" onClick={() => authStore.openDialog("login")}><LogIn className="h-4 w-4" />{t("Войти")}</Btn>
      </div>
    );
  else if (isLoading) body = <p className="text-center text-sm text-muted">{t("Загружаем…")}</p>;
  else if (error || !data) body = <Notice tone="danger">{factoryErrorText(errorDetail(error).code)}</Notice>;
  else
    body = (
      <div className="space-y-4">
        <div className="rounded-2xl bg-panel p-5 text-center ring-1 ring-line/70">
          <p className="text-sm text-muted">{t("Вас приглашают в организацию")}</p>
          <p className="mt-1 text-xl font-medium tracking-tight text-ink [overflow-wrap:anywhere]">{data.org.short_name ?? "—"}</p>
          <p className="mt-3 text-sm text-ink">{t("Роль")}: <b className="font-medium">{t(ROLE_LABEL[data.role])}</b></p>
          <p className="mt-1 text-xs text-muted">{t(ROLE_HINT[data.role])}</p>
          <p className="mt-3 text-xs text-muted">{t("Приглашение для {email}, действует до {date}", { email: data.email, date: fmtDate(data.expires_at) })}</p>
        </div>
        {!data.email_matches && <Notice tone="warning">{t("Вы вошли как {me}, а приглашение выписано на {email}. Войдите с нужной почтой.", { me: user.email, email: data.email })}</Notice>}
        {err && <Notice tone="danger">{err}</Notice>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Btn onClick={() => navigate("/factory")}>{t("Не сейчас")}</Btn>
          <Btn
            variant="primary"
            disabled={!data.email_matches || a.isLoading}
            onClick={async () => {
              setErr(null);
              try {
                const res = await accept(token).unwrap();
                navigate(`/factory/vendor?org=${res.org_id}`);
              } catch (e) {
                setErr(factoryErrorText(errorDetail(e).code));
              }
            }}
          >
            {t("Принять приглашение")}
          </Btn>
        </div>
      </div>
    );

  return (
    <Layout title={t("Приглашение")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-md pt-10">
          <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink"><Factory className="h-6 w-6" strokeWidth={1.6} /></span>
          <h1 className="mb-5 text-center text-2xl font-medium tracking-tight text-ink">{t("Приглашение в кабинет фабриканта")}</h1>
          {body}
        </div>
      </main>
    </Layout>
  );
}
