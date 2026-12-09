import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { t } from "../../../i18n/i18n";
import type { LoadKind, Scheme } from "../../../spravochnik/calc/deflection";
import { IBEAMS, IBEAM_SOURCE, ibeamByNo } from "../../../spravochnik/calc/ibeams";
import { checkStrength, FORCE_TEX, ibeamSection, maxForces, nearestIBeam, rectSection, tubeSection, type SectionProps } from "../../../spravochnik/calc/strength";
import { CalcFrame, Formula, Full, Invalid, NumField, Result, ResultGrid, Segmented, SelectField, Verdict, Warning } from "./ui";
import { fmt, numIn, texNum } from "./num";
import type { CalcProps } from "./types";

/** Расчёт балки на прочность (ТЗ: черновик 02). Сталь С255 в материале не приведена — в списке нет. */

const STEELS = {
  c245: { Ry: 240, label: "С245, Ry = 240 МПа" },
  c345a: { Ry: 340, label: "С345, t ≤ 10 мм, Ry = 340 МПа" },
  c345b: { Ry: 320, label: "С345, t 10–20 мм, Ry = 320 МПа" },
} as const;
type Steel = keyof typeof STEELS | "custom";
type SecKind = "gost" | "rect" | "tube" | "manual";

const pick = <T extends string>(v: string | null, allowed: readonly T[], def: T): T => (allowed.includes(v as T) ? (v as T) : def);

export default function StrengthCalc({ onLabVars }: CalcProps) {
  const [params] = useSearchParams();
  const fromSection = params.has("W");
  const [scheme, setScheme] = useState<Scheme>(() => pick(params.get("scheme"), ["simple", "cantilever"], "simple"));
  const [load, setLoad] = useState<LoadKind>(() => pick(params.get("load"), ["q", "P"], "q"));
  const [value, setValue] = useState(() => params.get("value") ?? "10");
  const [L, setL] = useState(() => params.get("L") ?? "4");
  const [kind, setKind] = useState<SecKind>(() => (fromSection ? "manual" : "gost"));
  const [beam, setBeam] = useState(() => (ibeamByNo(params.get("beam")) ? params.get("beam")! : "20"));
  const [b, setB] = useState("100");
  const [h, setH] = useState("200");
  const [D, setD] = useState("219");
  const [tt, setTt] = useState("8");
  const [W, setW] = useState(() => params.get("W") ?? "184");
  const [S, setS] = useState(() => params.get("S") ?? "104");
  const [I, setI] = useState(() => params.get("I") ?? "1840");
  const [tw, setTw] = useState(() => params.get("tw") ?? "5.2");
  const [steel, setSteel] = useState<Steel>("c245");
  const [Ry, setRy] = useState("240");
  const [gammaC, setGammaC] = useState("1");

  const loadMax = load === "q" ? 1000 : 10000;
  const v = { value: numIn(value, 0.01, loadMax), L: numIn(L, 0.1, 50), Ry: steel === "custom" ? numIn(Ry, 50, 1500) : STEELS[steel].Ry, gc: numIn(gammaC, 0.75, 1.1) };
  let sec: SectionProps | null = null;
  if (kind === "gost") sec = ibeamSection(ibeamByNo(beam)!);
  else if (kind === "rect") {
    const bb = numIn(b, 1, 5000), hh = numIn(h, 1, 5000);
    sec = bb && hh ? rectSection(bb, hh) : null;
  } else if (kind === "tube") {
    const DD = numIn(D, 1, 5000), t1 = numIn(tt, 0.1, 1000);
    sec = DD && t1 && t1 < DD / 2 ? tubeSection(DD, t1) : null;
  } else {
    const w = numIn(W, 0.001, 1e6), s = numIn(S, 0.001, 1e6), i = numIn(I, 0.001, 1e7), t1 = numIn(tw, 0.1, 1000);
    sec = w && s && i && t1 ? { W: w, S: s, I: i, tw: t1 } : null;
  }
  const tubeBad = kind === "tube" && numIn(D, 1, 5000) !== null && numIn(tt, 0.1, 1000) !== null && Number(numIn(tt, 0.1, 1000)) >= Number(numIn(D, 1, 5000)) / 2;
  const valid = v.value !== null && v.L !== null && v.Ry !== null && v.gc !== null && sec !== null;

  const res = useMemo(() => {
    if (!valid) return null;
    const forces = maxForces(scheme, load, v.value!, v.L!);
    return { ...checkStrength(forces, sec!, v.Ry!, v.gc!), nearest: nearestIBeam(forces, v.Ry!, v.gc!) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid, scheme, load, v.value, v.L, v.Ry, v.gc, sec?.W, sec?.S, sec?.I, sec?.tw]);

  // Подписи для запроса в Лабораторию — на языке статьи; ключи {…} — те же, что в lab_prompt её перевода
  const mm = t("мм");
  const sectionLabel = kind === "gost" ? t("двутавр №{no} по ГОСТ 8239-89", { no: beam }) : kind === "rect" ? `${t("прямоугольник")} ${b}×${h} ${mm}` : kind === "tube" ? `${t("труба")} ${D}×${tt} ${mm}` : `W = ${W} ${t("см³")}`;
  const steelLabel = steel === "custom" ? t("стали с Ry = {ry} МПа", { ry: Ry }) : t("стали {grade}", { grade: t(STEELS[steel].label).split(/[,，]/)[0] });
  useEffect(() => {
    if (!valid) return;
    onLabVars?.([
      [t("{сечение}"), sectionLabel],
      [t("из {сталь}"), t("из {steel}", { steel: steelLabel })],
      ["{L}", L],
      [t("{q} кН/м"), load === "q" ? `${value} ${t("кН/м")}` : `${value} ${t("кН")} (${t("сосредоточенная сила")})`],
    ]);
  }, [valid, sectionLabel, steelLabel, L, load, value, onLabVars]);

  // Перенос в калькулятор прогиба: схема, нагрузка, пролёт и сечение
  const deflectionLink = (() => {
    const q = new URLSearchParams({ scheme, load, value, L });
    if (kind === "gost") q.set("beam", beam);
    else if (sec) q.set("I", String(Number(sec.I.toPrecision(6))));
    return `/spravochnik/raschety/progib-balki?${q}`;
  })();

  return (
    <CalcFrame title={t("Калькулятор прочности балки")} testId="calc-strength"
      inputs={<>
        <Full><Segmented label={t("Схема")} value={scheme} onChange={(x) => setScheme(x as Scheme)} testId="calc-scheme"
          options={[{ value: "simple", label: t("Шарнирная балка") }, { value: "cantilever", label: t("Консоль") }]} /></Full>
        <Full><Segmented label={t("Нагрузка")} value={load} onChange={(x) => setLoad(x as LoadKind)} testId="calc-load"
          options={[{ value: "q", label: t("Равномерная q") }, { value: "P", label: scheme === "simple" ? t("Сила P посередине") : t("Сила P на конце") }]} /></Full>
        <NumField label={load === "q" ? "q" : "P"} unit={load === "q" ? t("кН/м") : t("кН")} value={value} onChange={setValue} min={0.01} max={loadMax} testId="calc-value"
          hint={t("Расчётная нагрузка")} />
        <NumField label={scheme === "simple" ? t("Пролёт L") : t("Вылет L")} unit={t("м")} value={L} onChange={setL} min={0.1} max={50} testId="calc-L" />
        <Full><SelectField label={t("Сечение")} value={kind} onChange={(x) => setKind(x as SecKind)} testId="calc-section-kind"
          options={[{ value: "gost", label: t("Двутавр ГОСТ 8239") }, { value: "rect", label: t("Прямоугольник") }, { value: "tube", label: t("Труба круглая") }, { value: "manual", label: t("Ввод W, S, I, tw") }]} /></Full>
        {kind === "gost" && <Full><SelectField label={t("Номер двутавра")} value={beam} onChange={setBeam} testId="calc-beam"
          options={IBEAMS.map((x) => ({ value: x.no, label: `№${x.no} — Wx = ${fmt(x.Wx, 1)} ${t("см³")}` }))} /></Full>}
        {kind === "rect" && <><NumField label="b" unit={t("мм")} value={b} onChange={setB} min={1} max={5000} /><NumField label="h" unit={t("мм")} value={h} onChange={setH} min={1} max={5000} hint={t("Размер в направлении изгиба")} /></>}
        {kind === "tube" && <><NumField label="D" unit={t("мм")} value={D} onChange={setD} min={1} max={5000} /><NumField label="t" unit={t("мм")} value={tt} onChange={setTt} min={0.1} max={1000} /></>}
        {kind === "manual" && <>
          <NumField label="W" unit={t("см³")} value={W} onChange={setW} min={0.001} max={1e6} testId="calc-W" />
          <NumField label="S" unit={t("см³")} value={S} onChange={setS} min={0.001} max={1e6} hint={t("Статический момент полусечения")} />
          <NumField label="I" unit={t("см⁴")} value={I} onChange={setI} min={0.001} max={1e7} />
          <NumField label="tw" unit={t("мм")} value={tw} onChange={setTw} min={0.1} max={1000} hint={t("Толщина стенки")} />
        </>}
        {kind === "gost" && <Full><p className="text-xs text-muted">{t("Табличные значения: {source}.", { source: t(IBEAM_SOURCE) })}</p></Full>}
        {kind === "manual" && fromSection && <Full><p className="text-xs text-muted">{t("Значения из калькулятора момента инерции")}</p></Full>}
        {tubeBad && <Full><Warning>{t("Толщина стенки должна быть меньше D/2")}</Warning></Full>}
        <Full><SelectField label={t("Сталь")} value={steel} onChange={(x) => setSteel(x as Steel)} testId="calc-steel"
          options={[...Object.entries(STEELS).map(([k, s]) => ({ value: k, label: t(s.label) })), { value: "custom", label: t("Своё Ry") }]} /></Full>
        <NumField label="Ry" unit={t("МПа")} value={steel === "custom" ? Ry : String(STEELS[steel].Ry)} onChange={setRy} min={50} max={1500} disabled={steel !== "custom"} />
        <NumField label="γc" value={gammaC} onChange={setGammaC} min={0.75} max={1.1} hint={t("Коэффициент условий работы")} testId="calc-gc" />
      </>}
      output={!res ? <Invalid /> : <>
        <Warning testId="calc-sp16-note">{t("Не заменяет расчёт по СП 16: устойчивость, пластика, ослабления не учтены.")}</Warning>
        <ResultGrid testId="calc-results">
          <Result label="Mmax" value={fmt(res.M, 2)} unit={t("кН·м")} testId="calc-M" />
          <Result label="Qmax" value={fmt(res.Q, 2)} unit={t("кН")} testId="calc-Q" />
          <Result label={`Rs = ${fmt(0.58, 2)} Ry`} value={fmt(res.Rs, 1)} unit={t("МПа")} />
          <Result strong label="σ" value={fmt(res.sigma, 1)} unit={t("МПа")} testId="calc-sigma" />
          <Result strong label="τ" value={fmt(res.tau, 1)} unit={t("МПа")} testId="calc-tau" />
          <Result label={t("Требуемый Wx")} value={fmt(res.Wreq, 1)} unit={t("см³")} testId="calc-wreq" />
          <Result label={t("Использование по (41)")} value={fmt(res.k41, 2)} testId="calc-k41" />
          <Result label={t("Использование по (42)")} value={fmt(res.k42, 2)} testId="calc-k42" />
          <Result label={t("Ближайший двутавр")} value={res.nearest ? `№${res.nearest.no}` : t("больше №60")} testId="calc-nearest" />
        </ResultGrid>
        <Verdict ok={res.ok} testId="calc-verdict">{res.ok ? t("Прочность обеспечена") : t("Прочность не обеспечена")}</Verdict>
        <Formula testId="calc-formula" tex={`\\begin{aligned}M_{max} &= ${FORCE_TEX[scheme][load].M} = ${texNum(res.M, 4)}\\ \\text{${t("кН")}}\\cdot\\text{${t("м")}} \\\\ \\sigma &= \\dfrac{M}{W} = \\dfrac{${texNum(res.M * 1e3)}}{${texNum(sec!.W * 1e-6)}} \\\\ &= ${texNum(res.sigma, 4)}\\ \\text{${t("МПа")}} \\le R_y\\gamma_c = ${texNum(v.Ry! * v.gc!, 4)}\\ \\text{${t("МПа")}}\\end{aligned}`} />
        <Formula tex={`\\begin{aligned}Q_{max} &= ${FORCE_TEX[scheme][load].Q} = ${texNum(res.Q, 4)}\\ \\text{${t("кН")}} \\\\ \\tau &= \\dfrac{Q\\,S}{I\\,t_w} = ${texNum(res.tau, 4)}\\ \\text{${t("МПа")}} \\\\ &\\le R_s\\gamma_c = ${texNum(res.Rs * v.gc!, 4)}\\ \\text{${t("МПа")}}\\end{aligned}`} />
        <Link to={deflectionLink} data-testid="calc-to-deflection" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-accent-text hover:underline">
          {t("Проверить прогиб")}<ArrowRight className="h-4 w-4" />
        </Link>
      </>}
    />
  );
}
