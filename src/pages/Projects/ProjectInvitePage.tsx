import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FolderKanban, LogIn } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { useAcceptProjectInviteMutation, useGetProjectInviteQuery } from "../../api/repository/ProjectsApi";
import { errorText, fmtDate, roleHint, roleLabel } from "../../projects/roles";
import { card, primary } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// P2: принятие приглашения по ссылке (GET /project-invites/{token}, POST …/accept). Принять может вошедший,
// у кого почта аккаунта совпадает с почтой приглашения. Ссылка — invite_url из ответа на приглашение.

export default function ProjectInvitePage() {
  const { token: inviteToken = "" } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const preview = useGetProjectInviteQuery(inviteToken, { skip: !token || !inviteToken });
  const [accept, { isLoading }] = useAcceptProjectInviteMutation();
  const [error, setError] = useState<string | null>(null);
  const invite = preview.data;

  const doAccept = async () => {
    setError(null);
    try {
      const project = await accept(inviteToken).unwrap();
      navigate(`/projects/${encodeURIComponent(project.id)}`, { replace: true });
    } catch (err) {
      setError(errorText(err, "Не удалось принять приглашение. Попробуйте ещё раз."));
    }
  };

  return (
    <Layout title={t("Приглашение в проект")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-md pt-10">
          <div data-testid="project-invite-page" className={`${card} flex flex-col items-center p-6 text-center sm:p-8`}>
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text"><FolderKanban className="h-6 w-6" strokeWidth={1.6} /></span>
            {!token ? (
              <>
                <h1 className="mb-2 text-xl font-medium tracking-tight text-ink">{t("Приглашение в проект")}</h1>
                <p className="mb-5 text-sm text-ink-2">{t("Войдите в аккаунт с той почтой, на которую пришло приглашение.")}</p>
                <button type="button" onClick={() => authStore.openDialog("login")} className={primary}><LogIn className="h-4 w-4" />{t("Войти")}</button>
              </>
            ) : preview.isLoading ? (
              <p className="text-sm text-muted">{t("Загрузка…")}</p>
            ) : preview.error ? (
              <>
                <h1 className="mb-2 text-xl font-medium tracking-tight text-ink">{t("Приглашение недоступно")}</h1>
                <p role="alert" className="mb-5 text-sm text-ink-2">{errorText(preview.error, "Приглашение не найдено или отозвано.")}</p>
                <Link to="/projects" className={primary}>{t("К проектам")}</Link>
              </>
            ) : invite && (
              <>
                <p className="text-sm text-muted">{t("@{handle} приглашает вас в проект", { handle: invite.invited_by.handle })}</p>
                <h1 className="mt-1 mb-3 text-xl font-medium tracking-tight text-ink [overflow-wrap:anywhere]">{invite.project.title}</h1>
                <p className="mb-1 text-sm text-ink">{t("Роль: {role}", { role: roleLabel(invite.role) })}</p>
                <p className="mb-4 text-xs text-muted">{roleHint(invite.role)}</p>
                <p className="mb-5 text-xs text-muted">{t("Ссылка действует до {date}.", { date: fmtDate(invite.expires_at) })}</p>
                {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
                <button type="button" data-action="accept" onClick={() => void doAccept()} disabled={isLoading} className={primary}>{isLoading ? t("Принимаем…") : t("Принять приглашение")}</button>
              </>
            )}
          </div>
        </div>
      </main>
    </Layout>
  );
}
