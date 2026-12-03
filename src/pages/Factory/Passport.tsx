import { useMemo, useState, type ReactNode } from "react";
import { BadgeCheck, Pencil, Plus, Trash2, X } from "lucide-react";
import { t } from "../../i18n/i18n";
import {
  errorDetail,
  useCreateCapabilityMutation,
  useDeleteCapabilityMutation,
  useGetFactoryCapabilitiesQuery,
  useGetFactoryCatalogQuery,
  useUpdateCapabilityMutation,
} from "../../api/repository/FactoryApi";
import type { Capability, CapabilityInput, CatalogProcess, FactoryCatalog, Org, TechClass } from "../../types/apiTypes/FactoryTypes";
import { CLASS_LETTER, CLASS_NAME, CLASS_ORDER, FILE_KIND, INSPECTION, PACKAGE_LEVELS, cname, factoryErrorText } from "./factory";
import { Btn, Chip, Dialog, Notice, Pill, Select, TextInput, Toggle } from "./ui";

/* ---------- Подписи параметров классов (для ошибок 422 с path) ---------- */
const PARAM_LABEL: Record<string, string> = {
  machines: "Установки", model: "Модель установки", count: "Количество установок", lasers: "Число лазеров", envelope_mm: "Рабочая зона, мм",
  powders_own_cert: "Свои сертификаты на порошок", min_wall_mm: "Минимальная стенка, мм", layer_um: "Толщина слоя, мкм", stress_relief: "Отжиг для снятия напряжений",
  technologies: "Технологии", high_temp: "Высокотемпературные полимеры", axes: "Число осей", accuracy_mm: "Точность, мм", roughness_ra_um: "Шероховатость Ra, мкм",
  edm: "Электроэрозия", cmm: "КИМ", thickness_mm: "Толщина листа, мм", bending: "Гибка", welding: "Сварка", alloys: "Сплавы", casting_mass_kg: "Масса отливки до, кг",
  molding: "Способ формовки", printed_patterns: "Печатные модели и формы", tooling: "Своя оснастка", heat_treatment: "Виды термообработки",
  hip_envelope_mm: "Рабочая зона ГИП, мм", coatings: "Покрытия", ct_envelope_mm: "Зона томографа, мм", scan_3d: "3D-сканирование",
  materials: "Материалы", lead_time_days: "Срок изготовления, дней", qty_min: "Партия от", qty_max: "Партия до",
};
const pathLabel = (path?: string) => {
  if (!path) return "";
  const keys = path.replace(/^params\./, "").split(".").map((k) => k.replace(/\[(\d+)\]/, (_m, i) => ` ${Number(i) + 1}`));
  return keys.map((k) => { const [name, idx] = k.split(" "); return t(PARAM_LABEL[name] ?? name) + (idx ? ` ${idx}` : ""); }).join(" → ");
};

type Xyz = { x: string; y: string; z: string };
const xyz = (v: unknown): Xyz => { const o = (v ?? {}) as Partial<Record<"x" | "y" | "z", number>>; return { x: o.x?.toString() ?? "", y: o.y?.toString() ?? "", z: o.z?.toString() ?? "" }; };
const xyzOut = (v: Xyz) => (v.x || v.y || v.z ? { x: Number(v.x), y: Number(v.y), z: Number(v.z) } : null);
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const list = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const fmtXyz = (e?: { x: number; y: number; z: number } | null) => (e ? `${e.x} × ${e.y} × ${e.z} ${t("мм")}` : "—");

const B_TECH = [{ code: "sls", label: "SLS" }, { code: "mjf", label: "MJF" }, { code: "fdm", label: "FDM" }, { code: "sla", label: "SLA" }];
const B_HT = [{ code: "peek", label: "PEEK" }, { code: "pei", label: "PEI" }];

/** id выдаёт сервер — при правке передаём прежний; прочие поля установки (as_built_tolerance_mm, materials…) сохраняем как есть */
type Machine = { id?: string; model: string; count: string; lasers: string; env: Xyz; extra: Record<string, unknown> };

/** Редактор строки паспорта: общие поля и параметры класса */
function CapabilityEditor({ org, catalog, cap, initialProcess, used, onClose }: { org: Org; catalog: FactoryCatalog; cap?: Capability; initialProcess?: string; used: string[]; onClose: () => void }) {
  const p = (cap?.params ?? {}) as Record<string, unknown>;
  const enabled = catalog.processes.filter((x) => x.enabled && (x.code === cap?.process_code || !used.includes(x.code)));
  const [process, setProcess] = useState(cap?.process_code ?? initialProcess ?? enabled[0]?.code ?? "");
  const proc = catalog.processes.find((x) => x.code === process);
  const cls = (proc?.tech_class ?? "A") as TechClass;

  const [materials, setMaterials] = useState<string[]>(cap?.materials ?? []);
  const [env, setEnv] = useState<Xyz>(xyz(cap?.envelope_mm));
  const [qtyMin, setQtyMin] = useState(cap?.qty_min?.toString() ?? "1");
  const [qtyMax, setQtyMax] = useState(cap?.qty_max?.toString() ?? "");
  const [lead, setLead] = useState(cap?.lead_time_days?.toString() ?? "");
  const [post, setPost] = useState<string[]>(cap?.post_processing ?? []);
  const [insp, setInsp] = useState<string[]>(cap?.inspection ?? ["dimensional"]);
  const [pkg, setPkg] = useState<string[]>(cap?.package_levels ?? ["U1", "U3"]);
  const [active, setActive] = useState(cap?.active ?? true);
  const [files, setFiles] = useState<string[]>(cap?.file_ids ?? []);
  // Параметры класса
  const [machines, setMachines] = useState<Machine[]>(() =>
    ((p.machines as Record<string, unknown>[] | undefined) ?? [{}]).map((raw) => {
      const { id, model, count, lasers, envelope_mm, ...extra } = raw as { id?: string; model?: string; count?: number; lasers?: number; envelope_mm?: unknown };
      return { id, model: model ?? "", count: count?.toString() ?? "1", lasers: lasers?.toString() ?? "1", env: xyz(envelope_mm), extra };
    }),
  );
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>);
  const [nums, setNums] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, String(v)])));
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(p)
        .filter(([k, v]) => typeof v === "string" || (Array.isArray(v) && !["technologies", "high_temp", "machines"].includes(k)))
        .map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v)]),
    ),
  );
  const [tags, setTags] = useState<Record<string, string[]>>({ technologies: (p.technologies as string[]) ?? [], high_temp: (p.high_temp as string[]) ?? [] });
  const [thick, setThick] = useState(() => { const tm = (p.thickness_mm ?? {}) as { min?: number; max?: number }; return { min: tm.min?.toString() ?? "", max: tm.max?.toString() ?? "" }; });
  const [hipEnv, setHipEnv] = useState<Xyz>(xyz(p.hip_envelope_mm));
  const [ctEnv, setCtEnv] = useState<Xyz>(xyz(p.ct_envelope_mm));

  const [err, setErr] = useState<{ text: string; path?: string } | null>(null);
  const [create, c] = useCreateCapabilityMutation();
  const [update, u] = useUpdateCapabilityMutation();
  const busy = c.isLoading || u.isLoading;
  const pe = (path: string) => (err?.path && (err.path === path || err.path === `params.${path}` || err.path.startsWith(`${path}.`) || err.path.startsWith(`params.${path}`)) ? err.text : null);

  const toggle = (arr: string[], set: (v: string[]) => void, code: string) => set(arr.includes(code) ? arr.filter((x) => x !== code) : [...arr, code]);
  const flag = (k: string, label: string) => <Toggle key={k} checked={!!flags[k]} onChange={(v) => setFlags((f) => ({ ...f, [k]: v }))} label={t(label)} />;
  const numIn = (k: string, label: string, step = "any") => (
    <TextInput key={k} label={t(label)} type="number" min={0} step={step} inputMode="decimal" value={nums[k] ?? ""} error={pe(k)} onChange={(e) => setNums((n) => ({ ...n, [k]: e.target.value }))} />
  );
  const textIn = (k: string, label: string, hint?: string) => (
    <TextInput key={k} label={t(label)} value={texts[k] ?? ""} hint={hint && t(hint)} error={pe(k)} onChange={(e) => setTexts((x) => ({ ...x, [k]: e.target.value }))} />
  );

  const params = (): Record<string, unknown> => {
    const n = (k: string) => num(nums[k] ?? "");
    const f = (k: string) => !!flags[k];
    switch (cls) {
      case "A":
        return {
          machines: machines.filter((m) => m.model.trim()).map((m) => ({ ...m.extra, ...(m.id ? { id: m.id } : {}), model: m.model.trim(), count: Number(m.count) || 0, lasers: Number(m.lasers) || 0, envelope_mm: xyzOut(m.env) ?? xyzOut(env) })),
          powders_own_cert: f("powders_own_cert"), min_wall_mm: n("min_wall_mm"), layer_um: n("layer_um"), stress_relief: f("stress_relief"),
        };
      case "B":
        return { technologies: tags.technologies, high_temp: tags.high_temp };
      case "V":
        return { axes: Number(nums.axes ?? 3) || 3, accuracy_mm: n("accuracy_mm"), roughness_ra_um: n("roughness_ra_um"), edm: f("edm"), cmm: f("cmm") };
      case "G":
        return { thickness_mm: { min: num(thick.min), max: num(thick.max) }, bending: f("bending"), welding: f("welding") };
      case "D":
      case "E":
        return { alloys: list(texts.alloys ?? ""), casting_mass_kg: n("casting_mass_kg"), molding: (texts.molding ?? "").trim() || null, printed_patterns: f("printed_patterns"), tooling: f("tooling") };
      case "ZH":
        return { heat_treatment: list(texts.heat_treatment ?? ""), hip_envelope_mm: xyzOut(hipEnv), coatings: list(texts.coatings ?? ""), ct_envelope_mm: xyzOut(ctEnv), scan_3d: f("scan_3d") };
    }
  };

  const save = async () => {
    setErr(null);
    if (!process) return setErr({ text: t("Выберите технологию") });
    if (!materials.length) return setErr({ text: t("Выберите хотя бы один материал"), path: "materials" });
    const e = xyzOut(env);
    if (!e || !(e.x > 0 && e.y > 0 && e.z > 0)) return setErr({ text: t("Укажите рабочую зону: три размера больше нуля"), path: "envelope_mm" });
    const ld = Number(lead);
    if (!Number.isInteger(ld) || ld < 1 || ld > 365) return setErr({ text: t("Срок — от 1 до 365 дней"), path: "lead_time_days" });
    const body: CapabilityInput = {
      process_code: process, materials, envelope_mm: e, params: params(), qty_min: num(qtyMin), qty_max: num(qtyMax), lead_time_days: ld,
      post_processing: post, inspection: insp, package_levels: pkg, active, file_ids: files,
    };
    try {
      if (cap) {
        const { process_code: _pc, ...rest } = body;
        void _pc;
        await update({ id: org.id, capId: cap.id, body: rest }).unwrap();
      } else await create({ id: org.id, body }).unwrap();
      onClose();
    } catch (x) {
      const d = errorDetail(x);
      const where = pathLabel(d.path);
      setErr({ text: (d.message && d.code === "params_invalid" ? d.message : factoryErrorText(d.code, d.message)) + (where ? ` (${where})` : ""), path: d.path });
    }
  };

  const byClass = useMemo(() => CLASS_ORDER.map((k) => ({ k, items: enabled.filter((x) => x.tech_class === k) })).filter((g) => g.items.length), [enabled]);
  const docFiles = org.files.filter((f) => f.kind !== "egrul_extract");

  const section = (title: string, children: ReactNode) => (
    <fieldset className="space-y-3 border-t border-line/70 pt-4">
      <legend className="-mt-1 mb-1 pr-2 text-sm font-medium text-ink">{title}</legend>
      {children}
    </fieldset>
  );
  const xyzIn = (label: string, v: Xyz, set: (v: Xyz) => void, path: string) => (
    <div>
      <p className="mb-1.5 text-sm text-muted">{label}</p>
      <div className="grid grid-cols-3 gap-2">
        {(["x", "y", "z"] as const).map((a) => (
          <input key={a} aria-label={`${label}: ${a.toUpperCase()}`} type="number" min={0} inputMode="decimal" placeholder={a.toUpperCase()} value={v[a]} onChange={(e) => set({ ...v, [a]: e.target.value })} aria-invalid={!!pe(path)} className="w-full min-w-0 rounded-2xl bg-card px-3 py-2.5 text-[15px] text-ink ring-1 ring-line placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent/50 aria-[invalid=true]:ring-danger/70" />
        ))}
      </div>
      {pe(path) && <p className="mt-1 text-xs text-danger">{pe(path)}</p>}
    </div>
  );

  return (
    <Dialog
      wide
      title={cap ? t("Строка паспорта: {name}", { name: cname(proc, process) }) : t("Новая строка паспорта")}
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>{t("Отмена")}</Btn>
          <Btn variant="primary" disabled={busy} onClick={save}>{busy ? t("Сохраняем…") : t("Сохранить строку")}</Btn>
        </>
      }
    >
      <div className="space-y-5">
        {cap?.verified && <Notice tone="warning">{t("Строка проверена платформой. После изменения отметка снимется до новой проверки.")}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={t("Технология")} required value={process} disabled={!!cap} onChange={(e) => setProcess(e.target.value)} className="sm:col-span-2">
            {byClass.map((g) => (
              <optgroup key={g.k} label={`${CLASS_LETTER[g.k]} · ${t(CLASS_NAME[g.k])}`}>
                {g.items.map((x) => <option key={x.code} value={x.code}>{cname(x)}</option>)}
              </optgroup>
            ))}
          </Select>
        </div>

        <div>
          <p className="mb-2 text-sm text-muted">{t("Материалы")} <span className="text-danger">*</span></p>
          <div className="flex flex-wrap gap-2">
            {catalog.materials.filter((m) => m.enabled !== false).map((m) => (
              <Chip key={m.code} active={materials.includes(m.code)} onClick={() => toggle(materials, setMaterials, m.code)} title={m.standard ?? undefined}>{cname(m)}</Chip>
            ))}
          </div>
          {pe("materials") && <p className="mt-1 text-xs text-danger">{pe("materials")}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {xyzIn(t("Наибольшая деталь (X × Y × Z), мм"), env, setEnv, "envelope_mm")}
          <TextInput label={t("Срок изготовления, рабочих дней")} required type="number" min={1} max={365} value={lead} onChange={(e) => setLead(e.target.value)} error={pe("lead_time_days")} />
          <TextInput label={t("Партия от, шт.")} type="number" min={1} value={qtyMin} onChange={(e) => setQtyMin(e.target.value)} error={pe("qty_min")} />
          <TextInput label={t("Партия до, шт.")} type="number" min={1} value={qtyMax} onChange={(e) => setQtyMax(e.target.value)} error={pe("qty_max")} hint={t("Пусто — без ограничения")} />
        </div>

        {section(t("Параметры класса {cls}", { cls: CLASS_LETTER[cls] }), (
          <>
            {cls === "A" && (
              <>
                {machines.map((m, i) => (
                  <div key={i} className="space-y-3 rounded-2xl bg-panel p-3 ring-1 ring-line/70">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-ink">{t("Установка {n}", { n: i + 1 })}</p>
                      {machines.length > 1 && (
                        <button type="button" aria-label={t("Убрать установку")} onClick={() => setMachines(machines.filter((_, j) => j !== i))} className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink"><X className="h-4 w-4" /></button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[1fr_110px_110px]">
                      <TextInput label={t("Модель установки")} value={m.model} placeholder="EP-M250" error={pe(`machines[${i}].model`)} onChange={(e) => setMachines(machines.map((x, j) => (j === i ? { ...x, model: e.target.value } : x)))} />
                      <TextInput label={t("Сколько")} type="number" min={1} value={m.count} error={pe(`machines[${i}].count`)} onChange={(e) => setMachines(machines.map((x, j) => (j === i ? { ...x, count: e.target.value } : x)))} />
                      <TextInput label={t("Лазеров")} type="number" min={1} value={m.lasers} error={pe(`machines[${i}].lasers`)} onChange={(e) => setMachines(machines.map((x, j) => (j === i ? { ...x, lasers: e.target.value } : x)))} />
                    </div>
                    {xyzIn(t("Рабочая зона установки, мм"), m.env, (v) => setMachines(machines.map((x, j) => (j === i ? { ...x, env: v } : x))), `machines[${i}].envelope_mm`)}
                  </div>
                ))}
                <Btn size="sm" onClick={() => setMachines([...machines, { model: "", count: "1", lasers: "1", env: { x: "", y: "", z: "" }, extra: {} }])}><Plus className="h-4 w-4" />{t("Ещё установка")}</Btn>
                <div className="grid gap-4 sm:grid-cols-2">
                  {numIn("min_wall_mm", "Минимальная стенка, мм")}
                  {numIn("layer_um", "Толщина слоя, мкм")}
                </div>
                {flag("powders_own_cert", "Свои сертификаты на порошок")}
                {flag("stress_relief", "Отжиг для снятия напряжений")}
              </>
            )}
            {cls === "B" && (
              <>
                <div className="flex flex-wrap gap-2">{B_TECH.map((x) => <Chip key={x.code} active={tags.technologies.includes(x.code)} onClick={() => setTags({ ...tags, technologies: tags.technologies.includes(x.code) ? tags.technologies.filter((y) => y !== x.code) : [...tags.technologies, x.code] })}>{x.label}</Chip>)}</div>
                <p className="text-sm text-muted">{t("Высокотемпературные полимеры")}</p>
                <div className="flex flex-wrap gap-2">{B_HT.map((x) => <Chip key={x.code} active={tags.high_temp.includes(x.code)} onClick={() => setTags({ ...tags, high_temp: tags.high_temp.includes(x.code) ? tags.high_temp.filter((y) => y !== x.code) : [...tags.high_temp, x.code] })}>{x.label}</Chip>)}</div>
              </>
            )}
            {cls === "V" && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Select label={t("Число осей")} value={nums.axes ?? "3"} onChange={(e) => setNums({ ...nums, axes: e.target.value })} error={pe("axes")}>
                    {["3", "4", "5"].map((a) => <option key={a} value={a}>{a}</option>)}
                  </Select>
                  {numIn("accuracy_mm", "Точность, мм")}
                  {numIn("roughness_ra_um", "Шероховатость Ra, мкм")}
                </div>
                {flag("edm", "Электроэрозия")}
                {flag("cmm", "КИМ")}
              </>
            )}
            {cls === "G" && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput label={t("Толщина листа от, мм")} type="number" min={0} value={thick.min} onChange={(e) => setThick({ ...thick, min: e.target.value })} error={pe("thickness_mm")} />
                  <TextInput label={t("Толщина листа до, мм")} type="number" min={0} value={thick.max} onChange={(e) => setThick({ ...thick, max: e.target.value })} />
                </div>
                {flag("bending", "Гибка")}
                {flag("welding", "Сварка")}
              </>
            )}
            {(cls === "D" || cls === "E") && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  {textIn("alloys", "Сплавы", "Через запятую")}
                  {numIn("casting_mass_kg", "Масса отливки до, кг")}
                  {textIn("molding", "Способ формовки")}
                </div>
                {flag("printed_patterns", "Печатные модели и формы")}
                {flag("tooling", "Своя оснастка")}
              </>
            )}
            {cls === "ZH" && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  {textIn("heat_treatment", "Виды термообработки", "Через запятую")}
                  {textIn("coatings", "Покрытия", "Через запятую")}
                  {xyzIn(t("Рабочая зона ГИП, мм"), hipEnv, setHipEnv, "hip_envelope_mm")}
                  {xyzIn(t("Зона томографа, мм"), ctEnv, setCtEnv, "ct_envelope_mm")}
                </div>
                {flag("scan_3d", "3D-сканирование")}
              </>
            )}
          </>
        ))}

        {section(t("Обработка и контроль"), (
          <>
            {catalog.post_processing.length > 0 && (
              <div className="flex flex-wrap gap-2">{catalog.post_processing.map((x) => <Chip key={x.code} active={post.includes(x.code)} onClick={() => toggle(post, setPost, x.code)}>{cname(x)}</Chip>)}</div>
            )}
            <p className="text-sm text-muted">{t("Контроль качества")}</p>
            <div className="flex flex-wrap gap-2">
              {(catalog.inspection.length ? catalog.inspection : INSPECTION.map((x) => ({ code: x.code, name: x.label }))).map((x) => (
                <Chip key={x.code} active={insp.includes(x.code)} onClick={() => toggle(insp, setInsp, x.code)}>{catalog.inspection.length ? cname(x) : t(x.name)}</Chip>
              ))}
            </div>
            <p className="text-sm text-muted">{t("Какие исходные данные принимаете")}</p>
            <div className="flex flex-wrap gap-2">
              {PACKAGE_LEVELS.map((x) => {
                const srv = catalog.package_levels?.find((y) => y.code === x.code);
                return <Chip key={x.code} active={pkg.includes(x.code)} onClick={() => toggle(pkg, setPkg, x.code)}><b className="font-semibold">{t(x.label)}</b>&nbsp;{srv ? cname(srv) : t(x.hint)}</Chip>;
              })}
            </div>
          </>
        ))}

        {docFiles.length > 0 && section(t("Документы к строке"), (
          <div className="flex flex-wrap gap-2">
            {docFiles.map((f) => <Chip key={f.id} active={files.includes(f.id)} onClick={() => toggle(files, setFiles, f.id)} title={t(FILE_KIND[f.kind])}>{f.name}</Chip>)}
          </div>
        ))}

        <Toggle checked={active} onChange={setActive} label={t("Строка включена")} hint={t("Выключенная строка остаётся в паспорте, но запросы по ней не приходят.")} />
        {err && <Notice tone="danger">{err.text}</Notice>}
      </div>
    </Dialog>
  );
}

function CapabilityRow({ cap, catalog, canEdit, onEdit, org }: { cap: Capability; catalog: FactoryCatalog; canEdit: boolean; onEdit: () => void; org: Org }) {
  const [update, u] = useUpdateCapabilityMutation();
  const [del, d] = useDeleteCapabilityMutation();
  const [confirm, setConfirm] = useState(false);
  const proc = catalog.processes.find((x) => x.code === cap.process_code);
  const mats = cap.materials.map((code) => cname(catalog.materials.find((m) => m.code === code), code));
  return (
    <li className={`rounded-2xl bg-card p-3 ring-1 ring-line/70 sm:p-4 ${cap.active ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15px] font-medium text-ink">{cname(proc, cap.process_code)}</p>
            {cap.verified ? (
              <Pill tone="bg-success-soft text-success"><BadgeCheck className="h-3.5 w-3.5" />{t("Проверено платформой")}</Pill>
            ) : (
              <Pill tone="bg-panel-2 text-muted">{t("Ждёт проверки")}</Pill>
            )}
            {!cap.active && <Pill tone="bg-panel-2 text-ink-2">{t("Выключена")}</Pill>}
          </div>
          <p className="mt-1 text-sm text-ink-2 [overflow-wrap:anywhere]">{mats.join(", ")}</p>
          <p className="mt-1 text-xs text-muted">
            {fmtXyz(cap.envelope_mm)} · {t("{n} раб. дн.", { n: cap.lead_time_days ?? "—" })}
            {cap.qty_min || cap.qty_max ? <> · {t("партия {from}–{to} шт.", { from: cap.qty_min ?? 1, to: cap.qty_max ?? "∞" })}</> : null}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-1">
            <label className="mr-1 inline-flex cursor-pointer items-center gap-2 text-xs text-muted">
              <span className="relative inline-flex">
                <input type="checkbox" role="switch" className="peer sr-only" checked={cap.active} disabled={u.isLoading} onChange={(e) => update({ id: org.id, capId: cap.id, body: { active: e.target.checked } })} />
                <span className="h-5 w-9 rounded-full bg-line-strong transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent" />
                <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
              </span>
              <span className="sr-only sm:not-sr-only">{cap.active ? t("Включена") : t("Выключена")}</span>
            </label>
            <button type="button" onClick={onEdit} aria-label={t("Изменить")} title={t("Изменить")} className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-panel-2 hover:text-ink"><Pencil className="h-4 w-4" /></button>
            <button type="button" onClick={() => setConfirm(true)} aria-label={t("Удалить")} title={t("Удалить")} className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="h-4 w-4" /></button>
          </div>
        )}
      </div>
      {confirm && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-danger-soft p-3 text-sm text-ink">
          <span className="min-w-0 flex-1">{t("Удалить строку паспорта?")}</span>
          <Btn size="sm" onClick={() => setConfirm(false)}>{t("Отмена")}</Btn>
          <Btn size="sm" variant="danger" disabled={d.isLoading} onClick={() => del({ id: org.id, capId: cap.id })}>{t("Удалить")}</Btn>
        </div>
      )}
    </li>
  );
}

/** Паспорт возможностей: строки по классам А–Ж */
export default function PassportBlock({ org }: { org: Org }) {
  const { data: catalog } = useGetFactoryCatalogQuery();
  const { data: caps = [], isLoading } = useGetFactoryCapabilitiesQuery(org.id);
  const [editor, setEditor] = useState<null | { cap?: Capability; process?: string }>(null);
  const canEdit = org.available_actions.includes("edit_capabilities");
  if (!catalog || isLoading) return <p className="text-sm text-muted">{t("Загружаем…")}</p>;
  const used = caps.map((c) => c.process_code);
  const procOf = (c: Capability) => catalog.processes.find((p) => p.code === c.process_code);
  const groups = CLASS_ORDER.map((k) => {
    const processes: CatalogProcess[] = catalog.processes.filter((p) => p.tech_class === k);
    return { k, processes, open: processes.filter((p) => p.enabled), rows: caps.filter((c) => (procOf(c)?.tech_class ?? c.tech_class) === k) };
  });
  const serverName = (k: TechClass) => catalog.tech_classes.find((c) => c.code === k);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t("Паспорт — что и в каких пределах вы делаете. По нему платформа подбирает запросы цен. Каждую строку проверяет технолог платформы.")}</p>
      {caps.length === 0 && <Notice tone="info">{t("Добавьте хотя бы одну строку — без неё заявку не отправить.")}</Notice>}
      <ul className="space-y-3">
        {groups.map((g) => (
          <li key={g.k} className="rounded-2xl bg-panel p-3 ring-1 ring-line/70 sm:p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold ${g.open.length ? "bg-accent-soft text-accent-text" : "bg-panel-2 text-subtle"}`}>{CLASS_LETTER[g.k]}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-ink">{serverName(g.k) ? cname(serverName(g.k)) : t(CLASS_NAME[g.k])}</p>
                <p className="text-xs text-muted [overflow-wrap:anywhere]">
                  {g.processes.length ? g.processes.map((p) => cname(p)).join(", ") : t("Технологии появятся позже")}
                </p>
              </div>
              {g.open.length === 0 ? (
                <Pill tone="bg-panel-2 text-muted">{t("Подключим позже")}</Pill>
              ) : (
                canEdit && g.open.some((p) => !used.includes(p.code)) && (
                  <Btn size="sm" onClick={() => setEditor({ process: g.open.find((p) => !used.includes(p.code))?.code })}><Plus className="h-4 w-4" />{t("Добавить")}</Btn>
                )
              )}
            </div>
            {g.rows.length > 0 && (
              <ul className="mt-3 space-y-2">
                {g.rows.map((c) => <CapabilityRow key={c.id} cap={c} catalog={catalog} canEdit={canEdit} org={org} onEdit={() => setEditor({ cap: c })} />)}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {editor && <CapabilityEditor org={org} catalog={catalog} cap={editor.cap} initialProcess={editor.process} used={used} onClose={() => setEditor(null)} />}
    </div>
  );
}
