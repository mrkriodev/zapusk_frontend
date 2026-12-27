import { useState } from "react";
import { reachGoal } from "../../analytics/metrika";
import { Bot, Building2, ClipboardList, Pencil, Plus, Users } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Layout from "../../components/Layout";
import { useAuth } from "../../auth/authStore";
import { t } from "../../i18n/i18n";
import { errorDetail, useGetMyOrgsQuery, useGetOrgQuery } from "../../api/repository/FactoryApi";
import type { Org } from "../../types/apiTypes/FactoryTypes";
import { MISSING, ROLE_LABEL, factoryErrorText } from "./factory";
import { BankForm, CompanyForm } from "./forms";
import { NeedLogin } from "./Join";
import MembersBlock from "./Members";
import PassportBlock from "./Passport";
import AgentSection from "./agent/AgentSection";
import { FACTORY_AGENT_ENABLED } from "../../config/features";
import { DocumentsBlock, StatusBanner, StatusPill } from "./shared";
import { fmtDate } from "./util";
import { Btn, Dialog, KV, Notice, Panel, Pill } from "./ui";
import SelectBox from "../../components/SelectBox";

const TABS = [
  { id: "company", label: "Компания", icon: Building2 },
  { id: "members", label: "Сотрудники", icon: Users },
  { id: "passport", label: "Паспорт", icon: ClipboardList },
  { id: "agent", label: "Агент", icon: Bot },
] as const;
const VISIBLE_TABS = TABS.filter((x) => x.id !== "agent" || FACTORY_AGENT_ENABLED);
type Tab = (typeof TABS)[number]["id"];

function CompanyTab({ org }: { org: Org }) {
  const [edit, setEdit] = useState<null | "company" | "bank">(null);
  const bd = org.bank_details;
  return (
    <div className="space-y-4">
      <Panel title={t("Данные компании")} actions={org.available_actions.includes("edit") && <Btn size="sm" onClick={() => setEdit("company")}><Pencil className="h-3.5 w-3.5" />{t("Изменить")}</Btn>}>
        <KV
          items={[
            [t("Полное наименование"), org.legal_name],
            [t("Краткое наименование"), org.short_name],
            [t("ИНН"), org.inn],
            [org.inn?.length === 12 ? t("ОГРНИП") : t("ОГРН"), org.ogrn],
            ...(org.inn?.length === 12 ? [] : ([[t("КПП"), org.kpp]] as [string, string | null][])),
            [t("Город"), [...new Set([org.city, org.region].filter(Boolean))].join(", ")],
            [t("Юридический адрес"), org.legal_address],
            [t("Фактический адрес"), org.actual_address && org.actual_address !== org.legal_address ? org.actual_address : org.legal_address ? t("совпадает с юридическим") : null],
            [t("Почта для связи"), org.contact_email],
            [t("Телефон"), org.contact_phone],
            [t("Сайт"), org.website && <a href={org.website} target="_blank" rel="noreferrer" className="text-accent-text hover:underline">{org.website.replace(/^https?:\/\//, "")}</a>],
            [t("О производстве"), org.description],
          ]}
        />
      </Panel>
      <Panel title={t("Банковские реквизиты")} actions={org.available_actions.includes("edit_bank") && <Btn size="sm" onClick={() => setEdit("bank")}><Pencil className="h-3.5 w-3.5" />{t("Изменить")}</Btn>}>
        {org.requisites_pending && <div className="mb-4"><Notice tone="warning">{t("Новые реквизиты ждут проверки: счета и выплаты по ним пока не готовятся.")}</Notice></div>}
        {bd ? (
          <KV items={[[t("Банк"), bd.bank_name], [t("БИК"), bd.bik], [t("Расчётный счёт"), bd.account], [t("Корреспондентский счёт"), bd.corr_account]]} />
        ) : (
          <p className="text-sm text-muted">{t("Реквизиты не заполнены.")}</p>
        )}
        {bd?.masked && <p className="mt-3 text-xs text-muted">{t("Полностью реквизиты видит только владелец.")}</p>}
      </Panel>
      <Panel title={t("Документы")}>
        <DocumentsBlock org={org} />
      </Panel>
      <Panel title={t("Правила для фабрикантов")}>
        {org.rules?.current_accepted ? (
          <p className="text-sm text-ink-2">{t("Приняты {date}, редакция {v}.", { date: fmtDate(org.rules.accepted_at), v: org.rules.accepted_version ?? "" })}</p>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-2">{org.rules?.accepted_version ? t("Правила обновились: вы принимали редакцию {v}. Примите текущую.", { v: org.rules.accepted_version }) : t("Правила ещё не приняты.")}</p>
            {org.available_actions.includes("accept_rules") && <Link to={`/factory/join?org=${org.id}&step=5`} className="text-sm font-medium text-accent-text hover:underline">{t("Принять правила")}</Link>}
          </div>
        )}
      </Panel>
      {edit === "company" && (
        <Dialog wide title={t("Данные компании")} onClose={() => setEdit(null)}>
          <CompanyForm org={org} onSaved={() => setEdit(null)} />
        </Dialog>
      )}
      {edit === "bank" && (
        <Dialog title={t("Банковские реквизиты")} onClose={() => setEdit(null)}>
          <BankForm org={org} onSaved={() => setEdit(null)} />
        </Dialog>
      )}
    </div>
  );
}

export default function FactoryVendor() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const { data: orgs, isLoading: loadingOrgs } = useGetMyOrgsQuery(undefined, { skip: !user });
  const orgId = params.get("org") ?? orgs?.[0]?.id ?? "";
  // Раздел «Агент» живёт по адресу /factory/vendor/agent (контракт T47, 5.1), остальные — ?tab=
  const tab = (pathname.replace(/\/$/, "").endsWith("/agent") ? "agent" : (VISIBLE_TABS.find((x) => x.id === params.get("tab"))?.id ?? "company")) as Tab;
  const openTab = (id: Tab, org: string) => (id === "agent" ? navigate(`/factory/vendor/agent?org=${org}`) : pathname.endsWith("/agent") ? navigate(`/factory/vendor?org=${org}&tab=${id}`) : setParams({ org, tab: id }));
  const { data: org, isLoading, error } = useGetOrgQuery(orgId, { skip: !user || !orgId });

  if (!user) return <NeedLogin title="Кабинет фабриканта" text="Кабинет доступен сотрудникам организации-фабриканта. Войдите в аккаунт." />;

  const firstMissingStep = org ? Math.min(...(org.missing ?? []).map((c) => MISSING[c]?.step ?? 6), 6) : 1;
  const fix = org && org.my_role === "owner" && ["draft", "changes_requested"].includes(org.status) ? () => navigate(`/factory/join?org=${org.id}&step=${org.status === "changes_requested" ? 1 : firstMissingStep}`) : undefined;

  return (
    <Layout title={t("Кабинет фабриканта")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-4xl pt-2 sm:pt-4">
          {loadingOrgs || (orgId && isLoading) ? (
            <p className="py-10 text-center text-sm text-muted">{t("Загружаем…")}</p>
          ) : !orgs?.length && !params.get("org") ? (
            <div className="mx-auto max-w-lg pt-10 text-center">
              <h1 className="text-2xl font-medium tracking-tight text-ink">{t("Вы пока не состоите в организации-фабриканте")}</h1>
              <p className="mt-2 text-[15px] text-muted">{t("Подайте заявку своей компании или попросите владельца организации прислать приглашение.")}</p>
              <Btn variant="primary" className="mt-6" onClick={() => { reachGoal("factory_join_click", { from: "vendor_empty" }); navigate("/factory/join"); }}><Plus className="h-4 w-4" />{t("Стать фабрикантом")}</Btn>
            </div>
          ) : error || !org ? (
            <Notice tone="danger">{factoryErrorText(errorDetail(error).code)}</Notice>
          ) : (
            <>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="min-w-0 text-[22px] font-medium leading-tight tracking-tight text-ink sm:text-[26px] [overflow-wrap:anywhere]">{org.short_name || org.legal_name}</h1>
                    <StatusPill status={org.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {t("ИНН {inn}", { inn: org.inn ?? "—" })}
                    {org.city && <> · {org.city}</>} · {t("ваша роль")}: <Pill tone="bg-panel-2 text-ink-2">{t(ROLE_LABEL[org.my_role])}</Pill>
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {orgs && orgs.length > 1 && (
                    <SelectBox variant="pill" aria-label={t("Организация")} value={org.id} onChange={(e) => setParams({ org: e.target.value, ...(tab !== "company" && tab !== "agent" ? { tab } : {}) })} className="max-w-[16rem]">
                      {orgs.map((o) => <option key={o.id} value={o.id}>{o.short_name || o.legal_name}</option>)}
                    </SelectBox>
                  )}
                  <Btn size="sm" variant="ghost" onClick={() => navigate("/factory/join?new=1")}><Plus className="h-4 w-4" />{t("Ещё организация")}</Btn>
                </div>
              </div>

              <div className="mb-4"><StatusBanner org={org} onFix={fix} /></div>

              <div role="tablist" aria-label={t("Разделы кабинета")} className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-panel p-1 ring-1 ring-line/70 sm:inline-flex sm:rounded-full">
                {VISIBLE_TABS.map((x) => (
                  <button
                    key={x.id}
                    role="tab"
                    type="button"
                    aria-selected={tab === x.id}
                    onClick={() => openTab(x.id, org.id)}
                    className={`flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition-colors sm:flex-none sm:rounded-full sm:px-4 ${tab === x.id ? "bg-card font-medium text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}
                  >
                    <x.icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    {t(x.label)}
                    {x.id === "members" && <span className="text-xs text-muted">{org.members.length}</span>}
                  </button>
                ))}
              </div>

              {tab === "company" && <CompanyTab org={org} />}
              {tab === "members" && <Panel title={t("Сотрудники и роли")}><MembersBlock org={org} /></Panel>}
              {tab === "passport" && <Panel title={t("Паспорт возможностей")}><PassportBlock org={org} /></Panel>}
              {tab === "agent" && <AgentSection org={org} />}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
