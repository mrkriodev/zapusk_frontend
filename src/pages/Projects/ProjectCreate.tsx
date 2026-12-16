import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, LogIn } from "lucide-react";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { useCreateWorkProjectMutation } from "../../api/repository/ProjectsApi";
import { errorText, fmtTerm } from "../../projects/roles";
import { card, field, label, primary } from "../../projects/styles";
import { t } from "../../i18n/i18n";

// P2 (ТЗ 9.6.3): мастер создания проекта — 1) название и описание, 2) сроки и проверка. POST /projects → карточка проекта.

const STEPS = ["Название и описание", "Сроки"];
const TITLE_MAX = 200;
const DESC_MAX = 5000;

export default function ProjectCreate() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [create, { isLoading }] = useCreateWorkProjectMutation();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [termError, setTermError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setTitleError(t("Укажите название проекта."));
    setStep(1);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (startsOn && endsOn && endsOn < startsOn) return setTermError(t("Окончание не может быть раньше начала."));
    setError(null);
    try {
      const project = await create({ title: title.trim(), description: description.trim() || null, starts_on: startsOn || null, ends_on: endsOn || null }).unwrap();
      navigate(`/projects/${encodeURIComponent(project.id)}`, { replace: true });
    } catch (err) {
      setError(errorText(err, "Не удалось создать проект. Попробуйте ещё раз."));
    }
  };

  return (
    <Layout title={t("Создать проект")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-xl pt-4">
          <Link to="/projects" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" />{t("Проекты")}</Link>
          <h1 className="mb-4 text-2xl font-medium tracking-tight text-ink sm:text-[28px]">{t("Новый проект")}</h1>

          {!token ? (
            <div data-testid="projects-guest" className={`${card} flex flex-col items-center p-8 text-center`}>
              <p className="text-sm text-ink-2">{t("Чтобы создать проект, войдите.")}</p>
              <button type="button" onClick={() => authStore.openDialog("login")} className={`${primary} mt-4`}><LogIn className="h-4 w-4" />{t("Войти")}</button>
            </div>
          ) : (
            <>
              <ol data-testid="wizard-steps" className="mb-4 flex items-center gap-2 text-sm">
                {STEPS.map((name, i) => (
                  <li key={name} aria-current={i === step ? "step" : undefined} className="flex min-w-0 items-center gap-2">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${i < step ? "bg-success-soft text-success" : i === step ? "bg-accent-strong text-white" : "bg-panel-3 text-muted"}`}>
                      {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className={`truncate ${i === step ? "font-medium text-ink" : "text-muted"}`}>{t(name)}</span>
                    {i < STEPS.length - 1 && <span aria-hidden className="mx-1 h-px w-6 shrink-0 bg-line-strong sm:w-10" />}
                  </li>
                ))}
              </ol>

              {step === 0 ? (
                <form noValidate onSubmit={next} data-step="1" className={`${card} space-y-4 sm:p-6`}>
                  <div>
                    <label htmlFor="p-title" className={label}>{t("Название")}</label>
                    <input id="p-title" autoFocus value={title} maxLength={TITLE_MAX} aria-invalid={Boolean(titleError)}
                      onChange={(e) => { setTitle(e.target.value); setTitleError(null); }}
                      placeholder={t("Например, Двигатель РД-1 для студенческой ракеты")} className={field} />
                    {titleError && <p role="alert" className="mt-1.5 text-sm text-danger">{titleError}</p>}
                  </div>
                  <div>
                    <label htmlFor="p-desc" className={label}>{t("Описание")} <span className="font-normal text-muted">{t("(необязательно)")}</span></label>
                    <textarea id="p-desc" value={description} maxLength={DESC_MAX} rows={5} onChange={(e) => setDescription(e.target.value)}
                      placeholder={t("Цель проекта, требования, что должно получиться")}
                      className={`${field} h-auto resize-y py-2.5 leading-relaxed`} />
                    <p className="mt-1 text-right text-xs text-subtle">{description.length} / {DESC_MAX}</p>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" className={primary}>{t("Далее")}<ArrowRight className="h-4 w-4" /></button>
                  </div>
                </form>
              ) : (
                <form noValidate onSubmit={(e) => void submit(e)} data-step="2" className={`${card} space-y-4 sm:p-6`}>
                  <p className="text-sm text-muted">{t("Сроки можно не указывать сейчас и задать позже в карточке проекта.")}</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="p-start" className={label}>{t("Начало")}</label>
                      <input id="p-start" type="date" value={startsOn} onChange={(e) => { setStartsOn(e.target.value); setTermError(null); }} className={field} />
                    </div>
                    <div>
                      <label htmlFor="p-end" className={label}>{t("Окончание")}</label>
                      <input id="p-end" type="date" value={endsOn} min={startsOn || undefined} aria-invalid={Boolean(termError)}
                        onChange={(e) => { setEndsOn(e.target.value); setTermError(null); }} className={field} />
                    </div>
                  </div>
                  {termError && <p role="alert" className="text-sm text-danger">{termError}</p>}
                  <dl data-testid="wizard-summary" className="space-y-2 rounded-xl bg-panel-2 p-3 text-sm">
                    <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">{t("Название")}</dt><dd className="min-w-0 font-medium text-ink [overflow-wrap:anywhere]">{title.trim()}</dd></div>
                    {description.trim() && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">{t("Описание")}</dt><dd className="line-clamp-3 min-w-0 text-ink-2">{description.trim()}</dd></div>}
                    <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">{t("Сроки")}</dt><dd className="text-ink-2">{fmtTerm(startsOn, endsOn) || t("не заданы")}</dd></div>
                  </dl>
                  <p className="text-xs text-muted">{t("Вы станете владельцем проекта. Участников пригласите на следующем шаге — в карточке проекта.")}</p>
                  {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                  <div className="flex justify-between gap-2">
                    <button type="button" onClick={() => setStep(0)} disabled={isLoading} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong hover:bg-panel-3">
                      <ArrowLeft className="h-4 w-4" />{t("Назад")}
                    </button>
                    <button type="submit" disabled={isLoading} data-testid="wizard-submit" className={primary}>{isLoading ? t("Создание…") : t("Создать проект")}</button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
