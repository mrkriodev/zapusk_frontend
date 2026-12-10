import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { checkDeflection, DEFLECTION_FORMULA, type LoadKind, type Requirement, type Scheme } from "../../../spravochnik/calc/deflection";
import { IBEAMS, IBEAM_SOURCE, ibeamByNo } from "../../../spravochnik/calc/ibeams";
import { CalcFrame, Formula, Full, Invalid, NumField, Result, ResultGrid, Segmented, SelectField, Verdict, Warning } from "./ui";
import { fmt, fmtSig, numIn, texNum } from "./num";
import type { CalcProps } from "./types";

/** Калькулятор прогиба (ТЗ: src/spravochnik/content/raschety/progib-balki.md, исходный черновик 01) */

const MATERIALS = { steel: { E: 206, label: "Сталь, 206 ГПа" }, d16t: { E: 72, label: "Алюминий Д16Т, 72 ГПа" } } as const;
type Material = keyof typeof MATERIALS | "custom";
type SectionMode = "manual" | "gost" | "section";
type ReqKey = "150" | "200" | "250" | "sp20" | "custom";

const pick = <T extends string>(v: string | null, allowed: readonly T[], def: T): T => (allowed.includes(v as T) ? (v as T) : def);

export default function DeflectionCalc({ onLabVars }: CalcProps) {
  const [params] = useSearchParams();
  // Данные из калькулятора момента инерции или расчёта на прочность (?I=…&L=…)
  const [scheme, setScheme] = useState<Scheme>(() => pick(params.get("scheme"), ["simple", "cantilever"], "simple"));
  const [load, setLoad] = useState<LoadKind>(() => pick(params.get("load"), ["q", "P"], "q"));
  const [value, setValue] = useState(() => params.get("value") ?? "10");
  const [L, setL] = useState(() => params.get("L") ?? "4");
  const [material, setMaterial] = useState<Material>("steel");
  const [E, setE] = useState("206");
  const [mode, setMode] = useState<SectionMode>(() => (ibeamByNo(params.get("beam")) ? "gost" : params.get("I") ? (params.get("from") === "section" ? "section" : "manual") : "gost"));
  const [I, setI] = useState(() => params.get("I") ?? "1840");
  const [beam, setBeam] = useState(() => (ibeamByNo(params.get("beam")) ? params.get("beam")! : "20"));
  const [req, setReq] = useState<ReqKey>("sp20");
  const [nCustom, setNCustom] = useState("300");

  const loadMax = load === "q" ? 1000 : 10000;
  const vals = {
    value: numIn(value, 0.01, loadMax),
    L: numIn(L, 0.1, 50),
    E: material === "custom" ? numIn(E, 1, 400) : MATERIALS[material].E,
    I: mode === "gost" ? ibeamByNo(beam)!.Ix : numIn(I, 0.001, 1e7),
    n: req === "custom" ? numIn(nCustom, 1, 10000) : 1,
  };
  const valid = Object.values(vals).every((v) => v !== null);
  const requirement: Requirement = req === "sp20" ? { kind: "sp20" } : { kind: "ratio", n: req === "custom" ? vals.n ?? 0 : Number(req) };

  const res = useMemo(
    () => (valid ? checkDeflection({ scheme, load, value: vals.value!, L: vals.L!, E: vals.E!, I: vals.I! }, requirement) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [valid, scheme, load, vals.value, vals.L, vals.E, vals.I, req, vals.n],
  );

  // Подписи для запроса в Лабораторию — на языке статьи; ключи {…} — те же, что в lab_prompt её перевода
  const sectionLabel = mode === "gost" ? t("двутавр №{no} по ГОСТ 8239-89", { no: beam }) : `I = ${fmtSig(vals.I ?? 0)} ${t("см⁴")}`;
  const materialLabel = material === "custom" ? `E = ${E} ${t("ГПа")}` : material === "steel" ? t("сталь, E = 206 ГПа") : t("Д16Т, E = 72 ГПа");
  useEffect(() => {
    if (!valid) return;
    onLabVars?.([
      [t("{схема}"), scheme === "simple" ? t("шарнирная балка") : t("консоль")],
      ["{L}", L],
      [t("{q} кН/м"), load === "q" ? `${value} ${t("кН/м")}` : `${value} ${t("кН")} (${scheme === "simple" ? t("сила посередине пролёта") : t("сила на конце консоли")})`],
      [t("{сечение}"), sectionLabel],
      [t("{материал}"), materialLabel],
    ]);
  }, [valid, scheme, L, load, value, sectionLabel, materialLabel, onLabVars]);

  const formula = res ? formulaTex(scheme, load, vals.value!, vals.L!, vals.E!, vals.I!, res.f) : "";

  return (
    <CalcFrame title={t("Калькулятор прогиба балки")} testId="calc-deflection"
      inputs={<>
        <Full><Segmented label={t("Схема")} value={scheme} onChange={(v) => setScheme(v as Scheme)} testId="calc-scheme"
          options={[{ value: "simple", label: t("Шарнирная балка") }, { value: "cantilever", label: t("Консоль") }]} /></Full>
        <Full><Segmented label={t("Нагрузка")} value={load} onChange={(v) => setLoad(v as LoadKind)} testId="calc-load"
          options={[{ value: "q", label: t("Равномерная q") }, { value: "P", label: scheme === "simple" ? t("Сила P посередине") : t("Сила P на конце") }]} /></Full>
        <NumField label={load === "q" ? "q" : "P"} unit={load === "q" ? t("кН/м") : t("кН")} value={value} onChange={setValue} min={0.01} max={loadMax} testId="calc-value" />
        <NumField label={scheme === "simple" ? t("Пролёт L") : t("Вылет L")} unit={t("м")} value={L} onChange={setL} min={0.1} max={50} testId="calc-L" />
        <SelectField label={t("Материал")} value={material} onChange={(v) => setMaterial(v as Material)} testId="calc-material"
          options={[{ value: "steel", label: t(MATERIALS.steel.label) }, { value: "d16t", label: t(MATERIALS.d16t.label) }, { value: "custom", label: t("Своё значение E") }]} />
        <NumField label="E" unit={t("ГПа")} value={material === "custom" ? E : String(MATERIALS[material].E)} onChange={setE} min={1} max={400} disabled={material !== "custom"} testId="calc-E" />
        <Full><SelectField label={t("Сечение")} value={mode} onChange={(v) => setMode(v as SectionMode)} testId="calc-section-mode"
          options={[
            { value: "manual", label: t("Ввод I вручную") },
            { value: "gost", label: t("Двутавр ГОСТ 8239") },
            ...(mode === "section" ? [{ value: "section", label: t("Из калькулятора момента инерции") }] : []),
          ]} /></Full>
        {mode === "gost" ? (
          <Full><SelectField label={t("Номер двутавра")} value={beam} onChange={setBeam} testId="calc-beam"
            options={IBEAMS.map((b) => ({ value: b.no, label: `№${b.no} — Ix = ${fmt(b.Ix, 0)} ${t("см⁴")}` }))} /></Full>
        ) : (
          <NumField label="I" unit={t("см⁴")} value={I} onChange={setI} min={0.001} max={1e7} testId="calc-I"
            hint={mode === "section" ? t("Значение из калькулятора момента инерции") : t("Относительно оси изгиба")} />
        )}
        {mode === "gost" && <Full><p className="text-xs text-muted">{t("Табличные значения: {source}.", { source: t(IBEAM_SOURCE) })}</p></Full>}
        <Full><SelectField label={t("Требование к прогибу")} value={req} onChange={(v) => setReq(v as ReqKey)} testId="calc-req"
          options={[
            { value: "sp20", label: t("СП 20, табл. Д.1 (интерполяция)") },
            { value: "150", label: "L/150" }, { value: "200", label: "L/200" }, { value: "250", label: "L/250" },
            { value: "custom", label: t("Своё L/n") },
          ]} /></Full>
        {req === "custom" && <NumField label="n" unit="L/n" value={nCustom} onChange={setNCustom} min={1} max={10000} testId="calc-n" />}
      </>}
      output={!res ? <Invalid /> : <>
        <ResultGrid testId="calc-results">
          <Result strong label={t("Прогиб f")} value={fmt(res.f, 2)} unit={t("мм")} testId="calc-f" />
          <Result label={t("Доля пролёта")} value={`L/${fmt(res.n, 0)}`} testId="calc-n-out" />
          <Result label={t("Предельный fu")} value={res.fu === null ? "—" : fmt(res.fu, 1)} unit={res.fu === null ? undefined : t("мм")} testId="calc-fu" />
          <Result label={t("Использование f/fu")} value={res.ratio === null ? "—" : fmt(res.ratio, 2)} testId="calc-ratio" />
        </ResultGrid>
        <Verdict ok={res.ok} testId="calc-verdict">{res.ok ? t("Проходит по прогибу") : t("Не проходит по прогибу")}</Verdict>
        {res.fu === null && req === "sp20" && <Warning testId="calc-sp20-gap">{t("Для пролёта больше 6 м значения табл. Д.1 на этой странице не приведены — выберите требование вручную.")}</Warning>}
        {res.large && <Warning testId="calc-large">{t("Прогиб велик (f/L > 1/50), линейная теория неприменима.")}</Warning>}
        <Formula tex={formula} testId="calc-formula" />
        {mode === "gost" && (
          <Link to={`/spravochnik/raschety/raschet-balki-na-prochnost?scheme=${scheme}&load=${load}&value=${encodeURIComponent(value)}&L=${encodeURIComponent(L)}&beam=${beam}`}
            className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-accent-text hover:underline" data-testid="calc-to-strength">
            {t("Проверить эту балку на прочность")}<ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </>}
    />
  );
}

/** Формула с подставленными числами в СИ: Н, м, Па, м⁴ */
function formulaTex(scheme: Scheme, load: LoadKind, value: number, L: number, E: number, I: number, f: number) {
  const { num, den } = DEFLECTION_FORMULA[scheme][load];
  const F = load === "q" ? "q" : "P";
  const pow = load === "q" ? 4 : 3;
  const head = `${num === 1 ? "" : `${num}\\,`}${F}\\,L^${pow}`;
  const numbers = `${num === 1 ? "" : `${num}\\cdot `}${texNum(value * 1e3)}\\cdot ${texNum(L)}^${pow}`;
  return `\\begin{aligned}f &= \\dfrac{${head}}{${den}\\,E\\,I} \\\\ &= \\dfrac{${numbers}}{${den}\\cdot ${texNum(E * 1e9)}\\cdot ${texNum(I * 1e-8)}} \\\\ &= ${texNum(f / 1e3, 3)}\\ \\text{${t("м")}} = ${texNum(f, 3)}\\ \\text{${t("мм")}}\\end{aligned}`;
}
