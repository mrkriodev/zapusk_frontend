import { useState } from "react";
import { t } from "../../i18n/i18n";
import { errorDetail, useCreateOrgMutation, usePutBankMutation, useUpdateOrgMutation } from "../../api/repository/FactoryApi";
import type { Org, OrgRequisites } from "../../types/apiTypes/FactoryTypes";
import { accountValid, bikValid, corrValid, emailValid, factoryErrorText, innValid, kppValid, ogrnValid } from "./factory";
import { Btn, Notice, TextArea, TextInput, Toggle } from "./ui";
import { clearLead, peekLead } from "./lead";

type CompanyDraft = Record<Exclude<keyof OrgRequisites, "country">, string>;
const EMPTY: CompanyDraft = {
  legal_name: "", short_name: "", inn: "", ogrn: "", kpp: "", region: "", city: "",
  legal_address: "", actual_address: "", website: "", contact_email: "", contact_phone: "", description: "",
};

const fromOrg = (org?: Org | null): CompanyDraft =>
  org ? (Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (org[k as keyof CompanyDraft] as string | null) ?? ""])) as CompanyDraft) : EMPTY;

/** Новая заявка: компания, почта и технология из формы на лендинге «/» (src/pages/Factory/lead.ts) */
const fromLead = (): CompanyDraft => {
  const lead = peekLead();
  if (!lead) return EMPTY;
  return { ...EMPTY, legal_name: lead.company ?? "", contact_email: lead.email ?? "", description: lead.technology ? `${t("Технология")}: ${lead.technology}` : "" };
};

const SERVER_FIELD: Record<string, keyof CompanyDraft> = { invalid_inn: "inn", inn_taken: "inn", invalid_ogrn: "ogrn", invalid_kpp: "kpp" };

function validateCompany(d: CompanyDraft): Partial<Record<keyof CompanyDraft, string>> {
  const e: Partial<Record<keyof CompanyDraft, string>> = {};
  if (!d.legal_name.trim()) e.legal_name = t("Укажите полное наименование");
  if (!d.inn) e.inn = t("Укажите ИНН");
  else if (!/^\d{10}$|^\d{12}$/.test(d.inn)) e.inn = t("ИНН — 10 цифр у юрлица или 12 у ИП");
  else if (!innValid(d.inn)) e.inn = factoryErrorText("invalid_inn");
  if (d.ogrn && !ogrnValid(d.ogrn)) e.ogrn = d.ogrn.length === 13 || d.ogrn.length === 15 ? factoryErrorText("invalid_ogrn") : t("ОГРН — 13 цифр, ОГРНИП — 15");
  if (d.kpp && !kppValid(d.kpp)) e.kpp = factoryErrorText("invalid_kpp");
  if (d.contact_email && !emailValid(d.contact_email)) e.contact_email = t("Проверьте почту.");
  return e;
}

/** Шаг «Компания»: создаёт черновик (POST) или сохраняет изменения (PATCH) */
export function CompanyForm({ org, onSaved, submitLabel }: { org?: Org | null; onSaved: (org: Org) => void; submitLabel?: string }) {
  const [d, setD] = useState<CompanyDraft>(() => (org ? fromOrg(org) : fromLead()));
  const [fromLanding] = useState(() => !org && peekLead() != null);
  const [sameAddress, setSameAddress] = useState(() => !org || !org.actual_address || org.actual_address === org.legal_address);
  const [errors, setErrors] = useState<Partial<Record<keyof CompanyDraft, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [create, c] = useCreateOrgMutation();
  const [update, u] = useUpdateOrgMutation();
  const busy = c.isLoading || u.isLoading;
  const locked = !!org && !org.available_actions.includes("edit");
  const isIp = d.inn.length === 12;

  const set = (k: keyof CompanyDraft) => (e: { target: { value: string } }) => {
    const v = ["inn", "ogrn"].includes(k) ? e.target.value.replace(/\D/g, "") : k === "kpp" ? e.target.value.toUpperCase().replace(/[^\dA-Z]/g, "") : e.target.value;
    setD((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };

  const save = async () => {
    setFormError(null);
    const e = validateCompany(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Partial<OrgRequisites> = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim() || null]));
    body.legal_name = d.legal_name.trim();
    if (sameAddress) body.actual_address = body.legal_address ?? null;
    try {
      const saved = org ? await update({ id: org.id, ...body }).unwrap() : await create({ ...body, country: "RU" }).unwrap();
      if (!org) clearLead();
      onSaved(saved);
    } catch (err) {
      const x = errorDetail(err);
      const field = x.code ? SERVER_FIELD[x.code] : undefined;
      if (field) setErrors({ [field]: factoryErrorText(x.code) });
      else setFormError(factoryErrorText(x.code, x.message));
    }
  };

  // T151: ИНН, ОГРН, КПП и почта проверяются сразу при уходе с поля, а не только по «Сохранить».
  // Автоподстановки реквизитов по ИНН нет: у бэкенда нет справочника ЕГРЮЛ.
  const BLUR_CHECK: (keyof CompanyDraft)[] = ["inn", "ogrn", "kpp", "contact_email"];
  const blur = (k: keyof CompanyDraft) => () => {
    if (!BLUR_CHECK.includes(k) || !d[k]) return;
    const message = validateCompany(d)[k];
    setErrors((p) => ({ ...p, [k]: message }));
  };

  const inp = (k: keyof CompanyDraft, label: string, extra: Partial<Parameters<typeof TextInput>[0]> = {}) => (
    <TextInput label={label} value={d[k]} onChange={set(k)} onBlur={blur(k)} error={errors[k]} disabled={locked || busy} {...extra} />
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-5"
    >
      {locked && <Notice tone="info">{t("В этом статусе данные изменить нельзя.")}</Notice>}
      {fromLanding && <Notice tone="info">{t("Подставили компанию, почту и технологию из заявки на главной. Проверьте и дополните реквизиты.")}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        {inp("inn", t("ИНН"), { required: true, inputMode: "numeric", maxLength: 12, autoComplete: "off", hint: t("10 цифр у юрлица, 12 у ИП. Проверяем контрольную сумму.") })}
        {inp("ogrn", isIp ? t("ОГРНИП") : t("ОГРН"), { required: true, inputMode: "numeric", maxLength: 15, autoComplete: "off" })}
        {inp("legal_name", t("Полное наименование"), { required: true, className: "sm:col-span-2", placeholder: t("Общество с ограниченной ответственностью «…»") })}
        {inp("short_name", t("Краткое наименование"), { placeholder: t("ООО «…»") })}
        {!isIp && inp("kpp", t("КПП"), { required: true, maxLength: 9, autoComplete: "off" })}
        {inp("region", t("Регион"), { placeholder: t("Московская область") })}
        {inp("city", t("Город"), { required: true, placeholder: t("Королёв") })}
        {inp("legal_address", t("Юридический адрес"), { required: true, className: "sm:col-span-2" })}
        <div className="sm:col-span-2">
          <Toggle checked={sameAddress} onChange={setSameAddress} label={t("Фактический адрес совпадает с юридическим")} />
        </div>
        {!sameAddress && inp("actual_address", t("Фактический адрес (производство)"), { className: "sm:col-span-2" })}
        {inp("contact_email", t("Почта для связи"), { required: true, type: "email", autoComplete: "email" })}
        {inp("contact_phone", t("Телефон"), { required: true, type: "tel", autoComplete: "tel", placeholder: "+7 …" })}
        {inp("website", t("Сайт"), { type: "url", placeholder: "https://", className: "sm:col-span-2" })}
        <TextArea label={t("О производстве")} className="sm:col-span-2" rows={3} value={d.description} onChange={set("description")} disabled={locked || busy} hint={t("Коротко: оборудование, опыт, отрасли. Клиенты увидят это после проверки.")} />
      </div>
      {formError && <Notice tone="danger">{formError}</Notice>}
      {!locked && (
        <div className="flex justify-end">
          <Btn type="submit" variant="primary" disabled={busy} className="w-full sm:w-auto">
            {busy ? t("Сохраняем…") : (submitLabel ?? t("Сохранить"))}
          </Btn>
        </div>
      )}
    </form>
  );
}

type BankDraft = { bank_name: string; bik: string; account: string; corr_account: string };

/** Шаг «Реквизиты»: банк, БИК, расчётный и корреспондентский счёт. Сервер присылает маску — поля вводятся заново */
export function BankForm({ org, onSaved, submitLabel }: { org: Org; onSaved: (org: Org) => void; submitLabel?: string }) {
  const bd = org.bank_details;
  const [d, setD] = useState<BankDraft>({ bank_name: bd?.bank_name ?? "", bik: bd?.bik ?? "", account: bd?.masked ? "" : (bd?.account ?? ""), corr_account: bd?.masked ? "" : (bd?.corr_account ?? "") });
  const [errors, setErrors] = useState<Partial<Record<keyof BankDraft, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [put, { isLoading }] = usePutBankMutation();
  const locked = !org.available_actions.includes("edit_bank");

  const set = (k: keyof BankDraft) => (e: { target: { value: string } }) => {
    setD((p) => ({ ...p, [k]: k === "bank_name" ? e.target.value : e.target.value.replace(/\D/g, "") }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };

  const save = async () => {
    setFormError(null);
    const e: Partial<Record<keyof BankDraft, string>> = {};
    if (!d.bank_name.trim()) e.bank_name = t("Укажите банк");
    if (!bikValid(d.bik)) e.bik = factoryErrorText("invalid_bik");
    if (!accountValid(d.account, d.bik)) e.account = /^\d{20}$/.test(d.account) ? factoryErrorText("invalid_account") : t("Расчётный счёт — 20 цифр");
    if (!corrValid(d.corr_account, d.bik)) e.corr_account = /^301\d{17}$/.test(d.corr_account) ? factoryErrorText("invalid_corr_account") : t("Корр. счёт — 20 цифр, начинается с 301");
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      onSaved(await put({ id: org.id, bank_name: d.bank_name.trim(), bik: d.bik, account: d.account, corr_account: d.corr_account }).unwrap());
    } catch (err) {
      const x = errorDetail(err);
      const f = ({ invalid_bik: "bik", invalid_account: "account", invalid_corr_account: "corr_account" } as Record<string, keyof BankDraft>)[x.code ?? ""];
      if (f) setErrors({ [f]: factoryErrorText(x.code) });
      else setFormError(factoryErrorText(x.code, x.message));
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-5"
    >
      {bd?.masked && <Notice tone="info">{t("Сохранены реквизиты со счётом {acc}. Чтобы изменить, введите их полностью.", { acc: bd.account ?? "" })}</Notice>}
      {org.status === "approved" && !locked && <Notice tone="warning">{t("После изменения реквизитов платформа проверит их заново. До проверки счета и выплаты по новым реквизитам не готовятся.")}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label={t("Банк")} required className="sm:col-span-2" value={d.bank_name} onChange={set("bank_name")} error={errors.bank_name} disabled={locked || isLoading} placeholder={t("ПАО Сбербанк")} />
        <TextInput label={t("БИК")} required inputMode="numeric" maxLength={9} value={d.bik} onChange={set("bik")} error={errors.bik} disabled={locked || isLoading} />
        <TextInput label={t("Корреспондентский счёт")} required inputMode="numeric" maxLength={20} value={d.corr_account} onChange={set("corr_account")} error={errors.corr_account} disabled={locked || isLoading} />
        <TextInput label={t("Расчётный счёт")} required inputMode="numeric" maxLength={20} className="sm:col-span-2" value={d.account} onChange={set("account")} error={errors.account} disabled={locked || isLoading} hint={t("Проверяем ключ счёта по БИК, как банк.")} />
      </div>
      {formError && <Notice tone="danger">{formError}</Notice>}
      {!locked && (
        <div className="flex justify-end">
          <Btn type="submit" variant="primary" disabled={isLoading} className="w-full sm:w-auto">
            {isLoading ? t("Сохраняем…") : (submitLabel ?? t("Сохранить реквизиты"))}
          </Btn>
        </div>
      )}
    </form>
  );
}
