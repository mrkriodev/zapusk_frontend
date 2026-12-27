import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Lock, Plus, Store, Trash2, X } from "lucide-react";
import { getLang, t } from "../../../i18n/i18n";
import { focusFirst, useDialogFocus } from "../../../components/useDialogFocus";
import { LICENSES } from "../../../modelplace/listingStore";
import { CATEGORIES, defaultDistribution } from "../../../modelplace/catalog";
import { useGetListingDraftQuery } from "../../../api/repository/ModelplaceApi";
import { errorCode } from "../../../api/repository/ListingsApi";
import { useAuth } from "../../../auth/authStore";
import ModelThumbnail from "../../../viewer/ModelThumbnail";
import SelectBox from "../../../components/SelectBox";
import CatalogTileCard from "../../Modelplace/components/CatalogTileCard";
import { useHumanSpec } from "../../../modelplace/specLabels";
import { LEGAL_MODELPLACE_CONSENT_VERSION } from "../../../constants/legal";
import { AUTHOR_NAME_CONSENT, authorNameConsent } from "./authorNameConsent";
import type { ListingFieldKey, ListingFields, ListingLang, ListingLicense } from "../../../types/apiTypes/ListingTypes";
import type { Distribution, ListingDraft, LockedSpecKey, ModelCategory, SpecItem, TechSpecsInput } from "../../../types/apiTypes/ModelplaceTypes";

export type PublishFormValues = ListingFields;

type PublishModelModalProps = {
  initialTitle: string;
  version: number;
  /** Объект Лаборатории: для предзаполнения характеристик и миниатюры */
  conversationId?: string;
  /** Режим «Исправить и отправить»: значения текущей заявки и комментарии модератора к полям */
  initial?: ListingFields;
  fieldComments?: Partial<Record<ListingFieldKey, string>> | null;
  mode?: "create" | "edit";
  busy?: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (values: PublishFormValues) => void;
};

const lockedCls = "cursor-default bg-panel-2 text-ink-2 focus:ring-line";

function LockLabel({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      {children}
      {on && <Lock aria-label={t("Из модели")} className="h-3 w-3 text-subtle" strokeWidth={2} />}
    </span>
  );
}

const field = "w-full rounded-2xl bg-card px-4 py-3 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60";
const small = "w-full min-w-0 rounded-xl bg-card px-3 py-2 text-sm text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-accent/60";

const CARD_LANGS: { value: ListingLang; label: string }[] = [
  { value: "ru", label: "Русский" },
  { value: "en", label: "English" },
  { value: "zh", label: "中文" },
];

function Remark({ text }: { text?: string }) {
  if (!text?.trim()) return null;
  return (
    <p className="mb-2 rounded-xl bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
      <span className="font-medium">{t("Модератор:")}</span> {text}
    </p>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="mb-5 border-t border-line pt-4">
      <legend className="float-left mb-1 w-full text-sm font-medium text-ink">{title}</legend>
      {hint && <p className="clear-both mb-3 text-xs leading-relaxed text-muted">{hint}</p>}
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

function Switch({ checked, onChange, label, disabled, hint }: { checked: boolean; onChange?: (v: boolean) => void; label: string; disabled?: boolean; hint?: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl px-1 py-1.5 ${disabled ? "cursor-default" : "cursor-pointer"}`}>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      <span aria-hidden className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 ${checked ? "bg-accent" : "bg-line-strong"} ${disabled ? "opacity-60" : ""}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[18px]" : "translate-x-0.5"}`} />
      </span>
      <span className="min-w-0 text-sm text-ink">
        {label}
        {disabled && <Lock className="ml-1 inline h-3 w-3 text-muted" strokeWidth={2} />}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

const toNum = (v: string): number | null => {
  const s = v.replace(",", ".").replace(/\s/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const str = (v: number | null | undefined) => (v == null ? "" : String(v));
const splitList = (v: string) => [...new Set(v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))];

type SpecRow = { key?: string; label: string; value: string; unit: string };

/** T175: версия PicoGK без STEP — сервер отвечает 409 step_required уже на GET /listings/draft */
export const STEP_REQUIRED_TEXT = "Для этой версии нет STEP: она построена PicoGK из воксельной сетки. Для публикации нужна версия со STEP: выберите вариант CadQuery или создайте новую версию.";

function PublishForm({ initialTitle, version, conversationId, initial, draft, fieldComments, mode = "create", busy = false, error, onCancel, onSubmit, stepRequired = false }: PublishModelModalProps & { draft?: ListingDraft; stepRequired?: boolean }) {
  const { user } = useAuth();
  const base: Partial<ListingFields> = { ...(draft ?? {}), ...(initial ?? {}) };
  // Ключи, которые сервер берёт из модели: показываем актуальные значения модели и не даём править
  const locked = new Set<LockedSpecKey>(draft?.model_fields_locked ?? []);
  const lk = (k: LockedSpecKey) => locked.has(k);
  const own: TechSpecsInput = initial?.tech_specs ?? draft?.tech_specs ?? {};
  const fromModel: TechSpecsInput = draft?.tech_specs ?? {};
  const ts: TechSpecsInput = { ...own, ...Object.fromEntries([...locked].filter((k) => k in fromModel).map((k) => [k, fromModel[k as keyof TechSpecsInput]])) };
  const [title, setTitle] = useState(initial?.title ?? draft?.title ?? initialTitle);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [license, setLicense] = useState<ListingLicense>(initial?.license ?? "personal");
  const [price, setPrice] = useState(initial && initial.price_rub > 0 ? String(initial.price_rub) : "");
  const [lang, setLang] = useState<ListingLang>(initial?.lang ?? getLang());
  const [category, setCategory] = useState<ModelCategory>((base.category as ModelCategory) ?? "other");
  const [summary, setSummary] = useState(base.summary ?? "");
  const [tags, setTags] = useState((base.tags ?? []).join(", "));
  const [material, setMaterial] = useState(ts.material ?? "");
  const [technology, setTechnology] = useState(techText(ts.technology));
  const [dims, setDims] = useState({ x: str(ts.dims_mm?.x), y: str(ts.dims_mm?.y), z: str(ts.dims_mm?.z) });
  const [mass, setMass] = useState(str(ts.mass_g));
  const [volume, setVolume] = useState(str(ts.volume_cm3));
  const [purpose, setPurpose] = useState(ts.purpose ?? "");
  const [recommended, setRecommended] = useState((ts.recommended_tech ?? []).map(techText).join(", "));
  const human = useHumanSpec();
  const [params, setParams] = useState<SpecRow[]>((ts.params ?? []).map((p: SpecItem) => ({ key: p.key, label: p.label ?? p.key ?? "", value: String(p.value ?? ""), unit: p.unit ?? "" })));
  const [dist, setDist] = useState<Distribution>(base.distribution ?? defaultDistribution(initial?.license ?? "personal"));
  const [distTouched, setDistTouched] = useState(!!base.distribution);
  const [formError, setFormError] = useState<string | null>(null);
  // Legal v2: имя автора видно всем посетителям только с отдельного согласия; по умолчанию галочка снята
  const [showName, setShowName] = useState(initial?.show_author_name ?? false);
  const fc = fieldComments ?? {};

  const years = /^years:(\d+)$/.exec(dist.term || "")?.[1] ?? "";
  const patchDist = (p: Partial<Distribution>) => {
    setDistTouched(true);
    setDist((d) => ({ ...d, ...p, resale_forbidden: true }));
  };
  const changeLicense = (l: ListingLicense) => {
    setLicense(l);
    // Пока автор не трогал условия, они следуют за лицензией
    if (!distTouched) setDist(defaultDistribution(l));
    else if (l !== "personal") setDist((d) => ({ ...d, max_units: null }));
  };

  const techSpecs = (): TechSpecsInput => ({
    material: material.trim() || null,
    technology: technology.trim() || null,
    dims_mm: dims.x || dims.y || dims.z ? { x: toNum(dims.x), y: toNum(dims.y), z: toNum(dims.z) } : null,
    mass_g: toNum(mass),
    volume_cm3: toNum(volume),
    purpose: purpose.trim() || null,
    recommended_tech: splitList(recommended),
    params: params
      .filter((p) => p.label.trim() && p.value.trim())
      .map((p) => ({ ...(p.key ? { key: p.key } : {}), label: p.label.trim(), value: toNum(p.value) ?? p.value.trim(), unit: p.unit.trim() || null })),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleanTitle = title.trim();
    const value = price.trim() === "" ? 0 : Number(price.replace(",", ".").replace(/\s/g, ""));
    if (cleanTitle.length < 3) return setFormError(t("Название — от 3 до 120 символов."));
    if (!Number.isFinite(value) || value < 0) return setFormError(t("Цена — число от 0. 0 — бесплатно."));
    if (summary.trim().length > 200) return setFormError(t("Краткое описание — не длиннее 200 символов."));
    if (license === "personal" && dist.max_units != null && (!Number.isInteger(dist.max_units) || dist.max_units < 1)) return setFormError(t("Количество для личной лицензии — целое число от 1."));
    setFormError(null);
    onSubmit({
      title: cleanTitle,
      description: description.trim(),
      license,
      price_rub: Math.round(value),
      lang,
      category,
      summary: summary.trim(),
      tags: splitList(tags).slice(0, 12),
      tech_specs: techSpecs(),
      distribution: { ...dist, max_units: license === "personal" ? dist.max_units : null, resale_forbidden: true, notes: dist.notes?.trim() || null },
      // Согласие на распространение имени — только при размещении; при повторной подаче сервер поле игнорирует
      ...(mode === "edit" ? {} : { show_author_name: showName, ...(showName ? { author_name_consent_version: LEGAL_MODELPLACE_CONSENT_VERSION } : {}) }),
    });
  };

  // Про отсутствие STEP уже сказано вверху окна — внизу не повторяем
  const stepText = t(STEP_REQUIRED_TEXT);
  const shownError = formError ?? (stepRequired && error === stepText ? null : error);
  const isEdit = mode === "edit";

  // Плитка так, как её увидят покупатели
  const s = techSpecs();
  const keySpecs: SpecItem[] = [
    ...(s.material ? [{ label: t("Материал"), value: s.material }] : []),
    ...(s.params ?? []),
    ...(s.mass_g != null ? [{ label: t("Масса"), value: s.mass_g, unit: t("г") }] : []),
    ...(s.dims_mm ? [{ label: t("Габариты"), value: [s.dims_mm.x, s.dims_mm.y, s.dims_mm.z].map((n) => n ?? "—").join("×"), unit: t("мм") }] : []),
  ].slice(0, 4);
  const lre = category === "engine_chamber" || (s.params ?? []).some((p) => /thrust|Pc_MPa|тяга/i.test(`${p.key ?? ""} ${p.label}`));

  return (
    <form
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-model-title"
      noValidate
      onSubmit={handleSubmit}
      className="thin-scroll relative max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-3xl bg-card p-5 shadow-[0_24px_64px_rgb(0_0_0/0.18)] sm:p-6"
    >
      <button type="button" onClick={onCancel} aria-label={t("Закрыть")} className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-ink-2 text-surface transition-colors hover:bg-ink">
        <X className="h-4 w-4" />
      </button>
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-panel-2">
        <Store className="h-5 w-5 text-ink" strokeWidth={1.7} />
      </div>
      <h2 id="publish-model-title" className="mb-1 pr-8 text-xl font-medium tracking-tight text-ink">
        {isEdit ? t("Исправить и отправить") : t("Разместить в Моделплейсе")}
      </h2>
      <p className="mb-5 text-sm leading-relaxed text-muted">
        {isEdit
          ? t("Версия модели v{version}. После исправления заявка снова уйдёт на проверку.", { version })
          : t("Версия модели v{version}. Модель появится в каталоге после проверки модератором.", { version })}
      </p>
      {stepRequired && (
        <p role="alert" data-testid="publish-step-required" className="mb-5 rounded-2xl bg-danger/10 px-4 py-3 text-sm leading-relaxed text-danger">
          {stepText}
        </p>
      )}

      <div className="grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div>
          <label className="mb-2 block text-sm text-muted" htmlFor="publish-title">{t("Название в каталоге")}</label>
          <Remark text={fc.title} />
          <input id="publish-title" type="text" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={`${field} mb-4`} />
        </div>
        <div>
          <label className="mb-2 block text-sm text-muted" htmlFor="publish-category">{t("Категория")}</label>
          <Remark text={fc.category} />
          <SelectBox id="publish-category" value={category} onChange={(e) => setCategory(e.target.value as ModelCategory)} wrapperClassName="mb-4" className="!h-12 !rounded-2xl !pl-4">
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{t(c.label)}</option>
            ))}
          </SelectBox>
        </div>
      </div>

      <label className="mb-2 flex items-baseline justify-between text-sm text-muted" htmlFor="publish-summary">
        <span>{t("Краткое описание для плитки")}</span>
        <span className={`text-xs tabular-nums ${summary.length > 200 ? "text-danger" : ""}`}>{summary.length}/200</span>
      </label>
      <Remark text={fc.summary} />
      <input id="publish-summary" type="text" value={summary} maxLength={240} onChange={(e) => setSummary(e.target.value)} placeholder={t("Одна строка: что это и для чего")} className={`${field} mb-4`} />

      <label className="mb-2 block text-sm text-muted" htmlFor="publish-desc">{t("Описание")}</label>
      <Remark text={fc.description} />
      <textarea
        id="publish-desc"
        value={description}
        maxLength={5000}
        rows={4}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t("Назначение, материал, ключевые параметры…")}
        className={`${field} mb-4 resize-none`}
      />

      <label className="mb-2 block text-sm text-muted" htmlFor="publish-tags">{t("Теги")}</label>
      <Remark text={fc.tags} />
      <input id="publish-tags" type="text" value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t("Через запятую: SLM, Inconel 718, ЖРД")} className={`${field} mb-1`} />
      {splitList(tags).length > 0 && (
        <ul className="mb-4 mt-2 flex flex-wrap gap-1.5" aria-label={t("Теги")}>
          {splitList(tags).slice(0, 12).map((tag) => <li key={tag} className="rounded-full bg-panel-2 px-2.5 py-0.5 text-xs text-ink-2">#{tag}</li>)}
        </ul>
      )}
      {splitList(tags).length === 0 && <div className="mb-4" />}

      <Group title={t("Характеристики")} hint={t("Заполнены из параметров модели — проверьте и дополните. Покупатель видит их до покупки; параметры генерации не публикуются.")}>
        <Remark text={fc.tech_specs} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-muted"><LockLabel on={lk("material")}>{t("Материал")}</LockLabel><input value={material} readOnly={lk("material")} onChange={(e) => setMaterial(e.target.value)} placeholder="Inconel 718" className={`${small} mt-1 ${lk("material") ? lockedCls : ""}`} /></label>
          <label className="block text-xs text-muted"><LockLabel on={lk("technology")}>{t("Технология изготовления")}</LockLabel><input value={technology} readOnly={lk("technology")} onChange={(e) => setTechnology(e.target.value)} placeholder="SLM" className={`${small} mt-1 ${lk("technology") ? lockedCls : ""}`} /></label>
        </div>
        <p className="mb-1 mt-3 text-xs text-muted"><LockLabel on={lk("dims_mm")}>{t("Габариты X × Y × Z, мм")}</LockLabel></p>
        <div className="grid grid-cols-3 gap-2">
          {(["x", "y", "z"] as const).map((k) => (
            <input key={k} aria-label={t("Габарит {axis}, мм", { axis: k.toUpperCase() })} inputMode="decimal" value={dims[k]} readOnly={lk("dims_mm")} onChange={(e) => setDims((d) => ({ ...d, [k]: e.target.value }))} placeholder={k.toUpperCase()} className={`${small} ${lk("dims_mm") ? lockedCls : ""}`} />
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-muted"><LockLabel on={lk("mass_g")}>{t("Масса, г")}</LockLabel><input inputMode="decimal" value={mass} readOnly={lk("mass_g")} onChange={(e) => setMass(e.target.value)} className={`${small} mt-1 ${lk("mass_g") ? lockedCls : ""}`} /></label>
          <label className="block text-xs text-muted"><LockLabel on={lk("volume_cm3")}>{t("Объём, см³")}</LockLabel><input inputMode="decimal" value={volume} readOnly={lk("volume_cm3")} onChange={(e) => setVolume(e.target.value)} className={`${small} mt-1 ${lk("volume_cm3") ? lockedCls : ""}`} /></label>
        </div>
        <label className="mt-3 block text-xs text-muted">{t("Назначение")}<input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t("Например: стендовые огневые испытания")} className={`${small} mt-1`} /></label>
        <label className="mt-3 block text-xs text-muted">{t("Рекомендованные технологии")}<input value={recommended} onChange={(e) => setRecommended(e.target.value)} placeholder={t("Через запятую: SLM, ЧПУ-доработка")} className={`${small} mt-1`} /></label>

        <p className="mb-1.5 mt-4 text-xs text-muted"><LockLabel on={lk("params")}>{t("Рабочие параметры")}</LockLabel></p>
        {lk("params") && params.length === 0 && <p className="text-sm text-subtle">{t("У модели нет рабочих параметров.")}</p>}
        <ul className="space-y-2">
          {params.map((p, i) => {
            // Вместо ключей (thrust_N, N) — подписи глоссария (T151-13), и в заблокированных, и в редактируемых строках.
            // Подпись автора не меняется; правка начинается с показанной подписи и сохраняется как есть, key остаётся.
            const shown = human({ key: p.key, label: p.label, value: p.value, unit: p.unit });
            return (
            <li key={i} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.7fr)_auto] gap-2">
              <input aria-label={t("Параметр")} readOnly={lk("params")} value={shown.label} onChange={(e) => setParams((ps) => ps.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder={t("Параметр")} className={`${small} ${lk("params") ? lockedCls : ""}`} />
              <input aria-label={t("Значение")} readOnly={lk("params")} value={p.value} onChange={(e) => setParams((ps) => ps.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder={t("Значение")} className={`${small} ${lk("params") ? lockedCls : ""}`} />
              <input aria-label={t("Единица")} readOnly={lk("params")} value={shown.unit ?? ""} onChange={(e) => setParams((ps) => ps.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} placeholder={t("Ед.")} className={`${small} ${lk("params") ? lockedCls : ""}`} />
              {!lk("params") && <button type="button" onClick={() => setParams((ps) => ps.filter((_, j) => j !== i))} aria-label={t("Удалить параметр «{name}»", { name: shown.label || "—" })} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger">
                <Trash2 className="h-4 w-4" strokeWidth={1.8} />
              </button>}
            </li>
            );
          })}
        </ul>
        {!lk("params") && <button type="button" onClick={() => setParams((ps) => [...ps, { label: "", value: "", unit: "" }])} className="mt-2 flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-accent-text hover:bg-accent-soft">
          <Plus className="h-4 w-4" /> {t("Добавить параметр")}
        </button>}
        {locked.size > 0 && <p className="mt-3 flex items-start gap-1.5 text-xs text-muted"><Lock className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />{t("Поля с замком берутся из модели и меняются только вместе с ней.")}</p>}
      </Group>

      <fieldset className="mb-5 border-t border-line pt-4">
        <legend className="mb-2 text-sm font-medium text-ink">{t("Лицензия")}</legend>
        <Remark text={fc.license} />
        <div className="grid gap-2 sm:grid-cols-3">
          {LICENSES.map((item) => (
            <label
              key={item.value}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl px-3.5 py-3 ring-1 transition-colors ${license === item.value ? "bg-panel-2 ring-accent/60" : "ring-line hover:bg-panel"}`}
            >
              <input type="radio" name="license" value={item.value} checked={license === item.value} onChange={() => changeLicense(item.value)} className="mt-1 accent-[var(--color-accent)]" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{t(item.label)}</span>
                <span className="block text-xs text-muted">{t(item.hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Remark text={fc.price} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm text-muted" htmlFor="publish-price">{t("Цена лицензии, ₽")}</label>
          <input id="publish-price" type="text" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={t("0 — бесплатно")} className={field} />
        </div>
        <div>
          <label className="mb-2 block text-sm text-muted" htmlFor="publish-lang">{t("Язык карточки")}</label>
          <SelectBox id="publish-lang" value={lang} onChange={(e) => setLang(e.target.value as ListingLang)} className="!h-12 !rounded-2xl !pl-4">
            {CARD_LANGS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </SelectBox>
        </div>
      </div>

      <Group title={t("Условия распространения")} hint={t("Что покупатель может делать с моделью. Эти пункты увидят в карточке модели.")}>
        <Remark text={fc.distribution} />
        <Switch checked={dist.factory_serial_allowed} onChange={(v) => patchDist({ factory_serial_allowed: v })} label={t("Можно заказать серийное изготовление на Фабрике")} />
        {license === "personal" && (
          <label className="my-1.5 flex flex-wrap items-center gap-2 px-1 text-sm text-ink">
            {t("Не больше, шт.")}
            <input aria-label={t("Не больше, шт.")} inputMode="numeric" value={str(dist.max_units)} onChange={(e) => patchDist({ max_units: e.target.value ? Number(e.target.value.replace(/[^\d]/g, "")) || null : null })} className={`${small} w-24`} />
            <span className="text-xs text-muted">{t("для личной лицензии")}</span>
          </label>
        )}
        <Switch checked={dist.modification_allowed} onChange={(v) => patchDist({ modification_allowed: v })} label={t("Можно изменять модель")} />
        <Switch checked={dist.attribution_required} onChange={(v) => patchDist({ attribution_required: v })} label={t("Нужно указывать автора")} />
        <Switch checked disabled label={t("Перепродавать файлы модели нельзя")} hint={t("Действует для всех лицензий")} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-muted">
            {t("Территория")}
            <SelectBox variant="compact" value={dist.territory} onChange={(e) => patchDist({ territory: e.target.value as Distribution["territory"] })} wrapperClassName="mt-1">
              <option value="world">{t("Весь мир")}</option>
              <option value="ru">{t("Россия")}</option>
            </SelectBox>
          </label>
          <label className="block text-xs text-muted">
            {t("Срок")}
            <span className="mt-1 flex gap-2">
              <SelectBox variant="compact" wrapperClassName="min-w-0 flex-1" value={years ? "years" : "perpetual"} onChange={(e) => patchDist({ term: e.target.value === "years" ? "years:5" : "perpetual" })}>
                <option value="perpetual">{t("Бессрочно")}</option>
                <option value="years">{t("На срок, лет")}</option>
              </SelectBox>
              {years && <input aria-label={t("Срок, лет")} inputMode="numeric" value={years} onChange={(e) => patchDist({ term: `years:${Math.max(1, Number(e.target.value.replace(/[^\d]/g, "")) || 1)}` })} className={`${small} w-16`} />}
            </span>
          </label>
        </div>
        <label className="mt-3 block text-xs text-muted">{t("Дополнительные условия")}<input value={dist.notes ?? ""} maxLength={500} onChange={(e) => patchDist({ notes: e.target.value })} className={`${small} mt-1`} /></label>
      </Group>

      {isEdit ? (
        // PUT /listings/{id} показ имени не меняет — только переключатель в карточке модели
        <p className="mb-5 rounded-xl bg-panel-2 px-3.5 py-3 text-xs leading-relaxed text-muted" data-testid="publish-show-name-note">
          {showName ? t("Имя автора показывается в карточке модели.") : t("Имя автора в карточке скрыто.")} {t("Изменить это можно переключателем в карточке модели в профиле.")}
        </p>
      ) : (
        <label className="mb-5 flex cursor-pointer items-start gap-2.5 rounded-xl bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-ink-2" data-testid="publish-show-name">
          <input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" />
          <span>
            {authorNameConsent(AUTHOR_NAME_CONSENT)}
            <span className="mt-0.5 block text-xs text-muted">
              {showName && !user?.name?.trim() ? t("В профиле не указано имя — пока его нет, в карточке будет «Автор скрыт».") : t("Без согласия в карточке будет «Автор скрыт». Изменить можно позже в карточке модели в профиле.")}
            </span>
          </span>
        </label>
      )}

      <div className="mb-5 border-t border-line pt-4">
        <p className="mb-1 text-sm font-medium text-ink">{t("Предпросмотр плитки")}</p>
        <p className="mb-3 text-xs text-muted">{t("Так модель будет выглядеть в каталоге после проверки.")}</p>
        <div className="mx-auto max-w-[300px]">
          <CatalogTileCard
            preview
            media={conversationId ? <ModelThumbnail conversationId={conversationId} version={version} title={title} mesh /> : undefined}
            tile={{
              id: "preview",
              title: title.trim() || t("Без названия"),
              summary: summary.trim() || null,
              category,
              preview_png_url: null,
              key_specs: keySpecs,
              price_rub: Math.max(0, Math.round(Number(price.replace(",", ".").replace(/\s/g, "")) || 0)),
              license,
              author: { name: showName ? user?.name ?? null : null, name_hidden: !showName, is_agent: false, agent_name: null },
              lre_label: lre,
              published_at: new Date().toISOString(),
              views: 0,
            }}
          />
        </div>
      </div>

      {fc.preview?.trim() && (
        <div className="mb-4">
          <p className="mb-2 text-sm text-muted">{t("Превью")}</p>
          <Remark text={fc.preview} />
          <p className="text-xs leading-relaxed text-muted">{t("Превью строится по модели. Чтобы его изменить, сохраните новую версию в Лаборатории и отправьте заявку снова.")}</p>
        </div>
      )}

      {shownError && <p role="alert" className="mb-4 text-sm text-danger">{shownError}</p>}

      <p className="mb-4 text-xs leading-relaxed text-muted">{t("Проверка занимает до 3 рабочих дней. О решении придёт уведомление в профиле.")}</p>

      <div className="sticky -bottom-6 -mx-5 flex flex-col-reverse gap-2 bg-card px-5 pb-1 pt-2 sm:-mx-6 sm:flex-row sm:px-6">
        <button type="button" onClick={onCancel} className="flex-1 rounded-full bg-panel-2 px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3">
          {t("Отмена")}
        </button>
        <button type="submit" disabled={busy || stepRequired} className="flex-1 whitespace-nowrap rounded-full bg-accent-strong px-4 py-3 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active disabled:opacity-60">
          {busy ? t("Отправка…") : t("Отправить на проверку")}
        </button>
      </div>
    </form>
  );
}

/** Окно «Разместить в Моделплейсе»: характеристики предзаполняются сервером из параметров версии модели. */
/** Код технологии из справочника сервера (slm, cnc…) → то, что удобно читать и править; сервер нормализует обратно. */
const TECH_TEXT: Record<string, string> = { slm: "SLM", ebm: "EBM", ded: "DED", cnc: "ЧПУ", casting: "Литьё", fdm: "FDM", sla: "SLA" };
const techText = (v: string | null | undefined) => (v ? TECH_TEXT[v] ?? v : "");

export default function PublishModelModal(props: PublishModelModalProps) {
  // Черновик нужен и при правке: из него — актуальные поля модели и список заблокированных ключей
  const needDraft = !!props.conversationId;
  const { data: draft, isLoading, error: draftError } = useGetListingDraftQuery(
    { conversation_id: props.conversationId ?? "", version: props.version, lang: getLang() },
    { skip: !needDraft },
  );
  // Окно и его заставка «Готовим карточку…» — одна область фокуса: Tab не уходит под окно, Escape закрывает
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, props.onCancel);
  const loading = needDraft && isLoading;
  // Заставка сменилась формой — фокус из заставки переходит в форму
  useEffect(() => {
    const root = ref.current;
    if (!loading && root && document.activeElement === root) focusFirst(root);
  }, [loading]);
  return (
    <div ref={ref} tabIndex={-1} className="fixed inset-0 z-[60] flex items-center justify-center p-4 focus:outline-none">
      <div className="absolute inset-0 bg-black/35" onClick={props.onCancel} />
      {loading ? (
        <div role="status" className="relative flex items-center gap-2 rounded-3xl bg-card px-6 py-5 text-sm text-muted shadow-[0_24px_64px_rgb(0_0_0/0.18)]">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t("Готовим карточку по параметрам модели…")}
        </div>
      ) : (
        <PublishForm {...props} draft={needDraft ? draft : undefined} stepRequired={needDraft && errorCode(draftError) === "step_required"} />
      )}
    </div>
  );
}
