import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Factory, LogIn } from "lucide-react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import Layout from "../../components/Layout";
import { reachGoal } from "../../analytics/metrika";
import { authStore, useAuth } from "../../auth/authStore";
import { t } from "../../i18n/i18n";
import { errorDetail, useAcceptRulesMutation, useGetFactoryCatalogQuery, useGetMyOrgsQuery, useGetOrgQuery, useSubmitOrgMutation } from "../../api/repository/FactoryApi";
import type { Org } from "../../types/apiTypes/FactoryTypes";
import { MISSING, factoryErrorText } from "./factory";
import { BankForm, CompanyForm } from "./forms";
import PassportBlock from "./Passport";
import { DocumentsBlock, StatusBanner } from "./shared";
import { fmtDate } from "./util";
import { Btn, Notice, Panel } from "./ui";

const STEPS = ["Компания", "Реквизиты", "Документы", "Паспорт", "Правила", "Отправка"];
const EDITABLE = ["draft", "changes_requested"];

export function NeedLogin({ title, text }: { title: string; text: string }) {
  return (
    <Layout title={t(title)}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-lg pt-12 text-center">
          <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink"><Factory className="h-6 w-6" strokeWidth={1.6} /></span>
          <h1 className="text-2xl font-medium tracking-tight text-ink">{t("Войдите в аккаунт")}</h1>
          <p className="mt-2 text-[15px] text-muted">{t(text)}</p>
          <Btn variant="primary" className="mt-6" onClick={() => authStore.openDialog("login")}><LogIn className="h-4 w-4" />{t("Войти")}</Btn>
        </div>
      </main>
    </Layout>
  );
}

function Stepper({ step, org, go }: { step: number; org?: Org; go: (n: number) => void }) {
  const done = (i: number) => {
    if (!org) return false;
    const miss = org.missing ?? [];
    return !Object.entries(MISSING).some(([code, m]) => m.step === i && miss.includes(code));
  };
  return (
    <nav aria-label={t("Шаги заявки")} className="mb-5">
      <p className="mb-2 text-sm text-muted sm:hidden">{t("Шаг {n} из {total}: {name}", { n: step, total: STEPS.length, name: t(STEPS[step - 1]) })}</p>
      <ol className="flex gap-1.5 sm:gap-2">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const current = n === step;
          const ok = n < 6 && done(n);
          return (
            <li key={s} className="min-w-0 flex-1">
              <button
                type="button"
                disabled={!org && n > 1}
                onClick={() => go(n)}
                aria-current={current ? "step" : undefined}
                className={`flex w-full items-center gap-2 rounded-xl px-1 py-1 text-left transition-colors disabled:cursor-not-allowed sm:flex-col sm:gap-1.5 sm:rounded-2xl sm:px-1.5 sm:py-2.5 sm:text-center ${current ? "sm:bg-accent-soft" : "sm:hover:bg-panel-2"} disabled:opacity-50`}
              >
                <span className={`flex h-1.5 w-full rounded-full sm:hidden ${current ? "bg-accent" : ok ? "bg-success" : "bg-line-strong"}`} />
                <span className={`hidden h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold sm:flex ${current ? "bg-accent-strong text-white" : ok ? "bg-success-soft text-success" : "bg-panel-2 text-muted"}`}>
                  {ok && !current ? <Check className="h-4 w-4" /> : n}
                </span>
                <span className={`sr-only w-full min-w-0 break-words text-xs leading-tight sm:not-sr-only sm:block lg:text-[13px] ${current ? "font-medium text-ink" : "text-ink-2"}`}>{t(s)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function RulesStep({ org, next }: { org: Org; next: () => void }) {
  const { data: catalog } = useGetFactoryCatalogQuery();
  const version = catalog?.rules?.version ?? org.rules?.current_version ?? "";
  const accepted = !!org.rules?.current_accepted;
  const [checked, setChecked] = useState(accepted);
  const [accept, { isLoading }] = useAcceptRulesMutation();
  const [error, setError] = useState<string | null>(null);
  const points = [
    "Платформа — комиссионер клиента: заключает договор с вами от своего имени и ручается за оплату (делькредере).",
    "Файлы заказчиков конфиденциальны: только для расчёта и изготовления, без передачи третьим лицам; доступ сотрудников пишется в журнал.",
    "Заказы и запросы цен — только по строкам паспорта; честная сортировка исполнителей без платного продвижения.",
    "Платформа может отключить организацию с причиной и ссылкой на пункт правил или закона; за санкции и экспортный контроль — в день выявления.",
  ];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-card p-4 ring-1 ring-line/70">
        <p className="text-[15px] font-medium text-ink">{catalog?.rules?.title ? t(catalog.rules.title) : t("Правила для фабрикантов")}</p>
        <p className="text-xs text-muted">{t("Редакция от {date}", { date: version ? fmtDate(version) : "—" })}</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
          {points.map((p) => <li key={p}>{t(p)}</li>)}
        </ul>
      </div>
      {org.rules?.accepted_version && !accepted && <Notice tone="warning">{t("Правила обновились: вы принимали редакцию {v}. Примите текущую.", { v: org.rules.accepted_version })}</Notice>}
      {accepted ? (
        <Notice tone="success">{t("Правила приняты {date}, редакция {v}.", { date: fmtDate(org.rules?.accepted_at), v: org.rules?.accepted_version ?? version })}</Notice>
      ) : (
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} disabled={!org.available_actions.includes("accept_rules")} />
          <span className="text-sm text-ink">{t("Я принимаю «Правила для фабрикантов» и условие о конфиденциальности файлов заказчиков от имени организации.")}</span>
        </label>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex justify-end">
        {accepted ? (
          <Btn variant="primary" onClick={next} className="w-full sm:w-auto">{t("Дальше")}<ArrowRight className="h-4 w-4" /></Btn>
        ) : (
          <Btn
            variant="primary"
            disabled={!checked || isLoading || !version}
            className="w-full sm:w-auto"
            onClick={async () => {
              setError(null);
              try {
                await accept({ id: org.id, rules_version: version }).unwrap();
                next();
              } catch (e) {
                setError(factoryErrorText(errorDetail(e).code));
              }
            }}
          >
            {t("Принять и продолжить")}
          </Btn>
        )}
      </div>
    </div>
  );
}

function SubmitStep({ org, go }: { org: Org; go: (n: number) => void }) {
  const navigate = useNavigate();
  const [submit, { isLoading }] = useSubmitOrgMutation();
  const [missing, setMissing] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = missing ?? org.missing ?? [];
  return (
    <div className="space-y-4">
      {list.length > 0 ? (
        <Notice tone="warning" title={t("Чтобы отправить заявку, осталось")}>
          <ul className="mt-1 space-y-1">
            {list.map((code) => {
              const m = MISSING[code];
              return (
                <li key={code} className="flex flex-wrap items-center gap-x-2">
                  <span>— {m ? t(m.label) : code}</span>
                  {m && <button type="button" onClick={() => go(m.step)} className="text-sm font-medium text-accent-text hover:underline">{t("к шагу «{name}»", { name: t(STEPS[m.step - 1]) })}</button>}
                </li>
              );
            })}
          </ul>
        </Notice>
      ) : (
        <Notice tone="success" title={t("Всё готово к отправке")}>
          {t("После отправки платформа проверит юрлицо, санкционные списки, реквизиты и документы. Срок — 3 рабочих дня. Данные на это время изменить нельзя.")}
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex justify-end">
        <Btn
          variant="primary"
          disabled={isLoading || list.length > 0 || !org.available_actions.includes("submit")}
          className="w-full sm:w-auto"
          onClick={async () => {
            setError(null);
            // Цель Метрики: нажали «Отправить на проверку» — подключение производства на /factory/join
            reachGoal("factory_join_click", { from: "join_submit" });
            try {
              await submit(org.id).unwrap();
              navigate(`/factory/vendor?org=${org.id}`);
            } catch (e) {
              const d = errorDetail(e);
              if (d.code === "incomplete" && d.missing) setMissing(d.missing);
              else setError(factoryErrorText(d.code));
            }
          }}
        >
          {isLoading ? t("Отправляем…") : t("Отправить на проверку")}
        </Btn>
      </div>
    </div>
  );
}

export default function FactoryJoin() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const orgParam = params.get("org");
  const fresh = params.get("new") === "1";
  const step = Math.min(6, Math.max(1, Number(params.get("step")) || 1));
  const { data: myOrgs, isLoading: loadingMine } = useGetMyOrgsQuery(undefined, { skip: !user || !!orgParam || fresh });
  const draft = myOrgs?.find((o) => o.my_role === "owner" && EDITABLE.includes(o.status));
  const orgId = orgParam ?? (fresh ? null : draft?.id ?? null);
  const { data: org, isLoading, error } = useGetOrgQuery(orgId ?? "", { skip: !user || !orgId });
  useGetFactoryCatalogQuery();

  const go = (n: number, id = org?.id) => setParams(id ? { org: id, step: String(n) } : { step: String(n) });
  useEffect(() => {
    document.querySelector("main")?.scrollTo({ top: 0 });
  }, [step]);

  if (!user) return <NeedLogin title="Стать фабрикантом" text="Заявку организации-фабриканта подаёт владелец аккаунта. Войдите или зарегистрируйтесь, чтобы начать." />;
  if (org && !EDITABLE.includes(org.status)) return <Navigate to={`/factory/vendor?org=${org.id}`} replace />;
  if (org && org.my_role !== "owner") return <Navigate to={`/factory/vendor?org=${org.id}`} replace />;

  const loading = (orgId && isLoading) || (!orgParam && !fresh && loadingMine);
  const titles = ["Данные компании", "Банковские реквизиты", "Документы", "Паспорт возможностей", "Правила для фабрикантов", "Проверка и отправка"];
  const hints = [
    "Как в ЕГРЮЛ или ЕГРИП. Сохраняем черновик — можно вернуться позже.",
    "Счёт, на который платформа будет перечислять оплату заказов.",
    "Выписка ЕГРЮЛ / ЕГРИП не старше 30 дней обязательна; сертификаты и доверенность — по необходимости.",
    "Технологии, материалы, габариты и сроки. Нужна хотя бы одна строка.",
    "Условия работы с платформой и конфиденциальность файлов заказчиков.",
    "Проверим, что всё заполнено, и отправим заявку.",
  ];

  return (
    <Layout title={t("Стать фабрикантом")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-3xl pt-2 sm:pt-4">
          {/* Название видно в шапке; заголовок страницы — для экранного диктора */}
          <h1 className="sr-only">{t("Стать фабрикантом")}</h1>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted">{t("Загружаем…")}</p>
          ) : error ? (
            <Notice tone="danger">{factoryErrorText(errorDetail(error).code)}</Notice>
          ) : (
            <>
              <Stepper step={step} org={org} go={(n) => go(n)} />
              {org?.status === "changes_requested" && <div className="mb-4"><StatusBanner org={org} /></div>}
              <Panel title={t(titles[step - 1])}>
                <p className="-mt-2 mb-5 text-sm text-muted">{t(hints[step - 1])}</p>
                {step === 1 && <CompanyForm org={org} submitLabel={t("Сохранить и дальше")} onSaved={(o) => go(2, o.id)} />}
                {step === 2 && org && <BankForm org={org} submitLabel={t("Сохранить и дальше")} onSaved={() => go(3)} />}
                {step === 3 && org && (
                  <>
                    <DocumentsBlock org={org} />
                    <StepNav back={() => go(2)} next={() => go(4)} />
                  </>
                )}
                {step === 4 && org && (
                  <>
                    <PassportBlock org={org} />
                    <StepNav back={() => go(3)} next={() => go(5)} />
                  </>
                )}
                {step === 5 && org && <RulesStep org={org} next={() => go(6)} />}
                {step === 6 && org && <SubmitStep org={org} go={(n) => go(n)} />}
              </Panel>
              {step > 1 && step !== 3 && step !== 4 && (
                <button type="button" onClick={() => go(step - 1)} className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
                  <ArrowLeft className="h-4 w-4" />{t("Назад")}
                </button>
              )}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}

function StepNav({ back, next }: { back: () => void; next: () => void }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line/70 pt-4 sm:flex-row sm:justify-between">
      <Btn variant="ghost" onClick={back}><ArrowLeft className="h-4 w-4" />{t("Назад")}</Btn>
      <Btn variant="primary" onClick={next}>{t("Дальше")}<ArrowRight className="h-4 w-4" /></Btn>
    </div>
  );
}
