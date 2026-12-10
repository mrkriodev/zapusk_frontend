import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { IBEAMS, IBEAM_SOURCE, ibeamByNo } from "../../../spravochnik/calc/ibeams";
import { sectionProps, validateShape, type SectionResult, type Shape } from "../../../spravochnik/calc/section";
import { CalcFrame, Full, Invalid, NumField, Result, ResultGrid, Segmented, SelectField, Warning } from "./ui";
import { fmt, fmtSig, numIn } from "./num";
import type { CalcProps } from "./types";

/**
 * Момент инерции и характеристики сечения (ТЗ: черновик 04). Швеллер, уголок и тавр пока не поддержаны.
 * Двутавр ГОСТ 8239 — табличные значения (с уклоном полок и скруглениями), двутавр по размерам — три прямоугольника.
 */

type Kind = "rect" | "circle" | "tube" | "rectTube" | "gost" | "ibeam";
type Unit = "mm" | "cm" | "m";
const UNIT_DIV: Record<Unit, { I: number; W: number; A: number; len: number; label: string }> = {
  mm: { I: 1, W: 1, A: 1, len: 1, label: "мм" },
  cm: { I: 1e4, W: 1e3, A: 1e2, len: 10, label: "см" },
  m: { I: 1e12, W: 1e9, A: 1e6, len: 1e3, label: "м" },
};

const DEFAULTS = { b: "100", h: "200", d: "50", D: "57", t: "3.5", B: "100", H: "200", tr: "5", ih: "200", ib: "100", is: "5.2", it: "8.4" };

export default function SectionCalc({ onLabVars }: CalcProps) {
  const [kind, setKind] = useState<Kind>("rect");
  const [f, setF] = useState(DEFAULTS);
  const [beam, setBeam] = useState("20");
  const [axis, setAxis] = useState<"x" | "y">("x");
  const [unit, setUnit] = useState<Unit>("cm");
  const set = (k: keyof typeof DEFAULTS) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const n = (k: keyof typeof DEFAULTS) => numIn(f[k], 0.1, 5000);

  const shape: Shape | null = (() => {
    const v = (...ks: (keyof typeof DEFAULTS)[]) => ks.map(n);
    switch (kind) {
      case "rect": { const [b, h] = v("b", "h"); return b && h ? { kind, b, h } : null; }
      case "circle": { const [d] = v("d"); return d ? { kind, d } : null; }
      case "tube": { const [D, tt] = v("D", "t"); return D && tt ? { kind, D, t: tt } : null; }
      case "rectTube": { const [B, H, tt] = v("B", "H", "tr"); return B && H && tt ? { kind, B, H, t: tt } : null; }
      case "ibeam": { const [h, b, s, tt] = v("ih", "ib", "is", "it"); return h && b && s && tt ? { kind, h, b, s, t: tt } : null; }
      case "gost": { const g = ibeamByNo(beam)!; return { kind: "ibeam", h: g.h, b: g.b, s: g.s, t: g.t }; }
    }
  })();
  const error = shape && kind !== "gost" ? validateShape(shape) : null;

  const shapeKey = JSON.stringify(shape);
  const res: SectionResult | null = useMemo(() => {
    if (!shape || error) return null;
    if (kind !== "gost") return sectionProps(shape);
    // Сортамент: табличные значения ГОСТ, а не расчёт по прямоугольникам
    const g = ibeamByNo(beam)!;
    const A = g.A * 100, Ix = g.Ix * 1e4, Iy = g.Iy * 1e4;
    return { A, cx: g.b / 2, cy: g.h / 2, Ix, Iy, Wx: g.Wx * 1e3, Wy: g.Wy * 1e3, ix: Math.sqrt(Ix / A), iy: Math.sqrt(Iy / A), mass: g.mass, width: g.b, height: g.h };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKey, error, kind, beam]);

  // Подписи для запроса в Лабораторию — на языке статьи; ключ {…} — тот же, что в lab_prompt её перевода
  const kindLabel = { rect: t("прямоугольник"), circle: t("круг"), tube: t("труба круглая"), rectTube: t("труба профильная"), gost: t("двутавр №{no} по ГОСТ 8239-89", { no: beam }), ibeam: t("двутавр") }[kind];
  const mm = t("мм");
  const dims = kind === "rect" ? `${f.b}×${f.h} ${mm}` : kind === "circle" ? `d = ${f.d} ${mm}` : kind === "tube" ? `${f.D}×${f.t} ${mm}` : kind === "rectTube" ? `${f.B}×${f.H}×${f.tr} ${mm}` : kind === "ibeam" ? `h = ${f.ih}, b = ${f.ib}, s = ${f.is}, t = ${f.it} ${mm}` : "";
  useEffect(() => {
    if (res) onLabVars?.([[t("{эскиз или размеры}"), `${kindLabel}${dims ? ` ${dims}` : ""}`], ["\\(I_x\\)", "Ix"], ["\\(I_y\\)", "Iy"], ["\\(W\\)", "W"]]);
  }, [res, kindLabel, dims, onLabVars]);

  const u = UNIT_DIV[unit];
  const I = res ? (axis === "x" ? res.Ix : res.Iy) : 0;
  const W = res ? (axis === "x" ? res.Wx : res.Wy) : 0;
  const links = res ? (() => {
    const Icm = Number((I / 1e4).toPrecision(6));
    const defl = kind === "gost" && axis === "x" ? `beam=${beam}` : `I=${Icm}&from=section`;
    // Для прочности: S полусечения и толщина стенки — только для двутавра ГОСТ (табличные) и прямоугольника
    const g = ibeamByNo(beam);
    let strength: string | null = null;
    if (kind === "gost" && axis === "x" && g) strength = `beam=${beam}`;
    else if (kind === "rect" && shape?.kind === "rect") {
      const [bb, hh] = axis === "x" ? [shape.b, shape.h] : [shape.h, shape.b];
      strength = new URLSearchParams({ W: String(Number(((bb * hh * hh) / 6 / 1e3).toPrecision(6))), S: String(Number(((bb * hh * hh) / 8 / 1e3).toPrecision(6))), I: String(Icm), tw: String(bb) }).toString();
    }
    return { defl: `/spravochnik/raschety/progib-balki?${defl}`, strength: strength && `/spravochnik/raschety/raschet-balki-na-prochnost?${strength}` };
  })() : null;

  return (
    <CalcFrame title={t("Калькулятор момента инерции сечения")} testId="calc-section"
      inputs={<>
        <Full><SelectField label={t("Тип сечения")} value={kind} onChange={(x) => setKind(x as Kind)} testId="calc-kind"
          options={[
            { value: "rect", label: t("Прямоугольник") }, { value: "circle", label: t("Круг") }, { value: "tube", label: t("Труба круглая") },
            { value: "rectTube", label: t("Труба профильная") }, { value: "gost", label: t("Двутавр ГОСТ 8239") }, { value: "ibeam", label: t("Двутавр по размерам") },
          ]} /></Full>
        {kind === "rect" && <><NumField label="b" unit={t("мм")} value={f.b} onChange={set("b")} min={0.1} max={5000} testId="calc-b" /><NumField label="h" unit={t("мм")} value={f.h} onChange={set("h")} min={0.1} max={5000} testId="calc-h" /></>}
        {kind === "circle" && <NumField label="d" unit={t("мм")} value={f.d} onChange={set("d")} min={0.1} max={5000} testId="calc-d" />}
        {kind === "tube" && <><NumField label="D" unit={t("мм")} value={f.D} onChange={set("D")} min={0.1} max={5000} testId="calc-D" /><NumField label={t("t стенки")} unit={t("мм")} value={f.t} onChange={set("t")} min={0.1} max={5000} testId="calc-t" /></>}
        {kind === "rectTube" && <><NumField label="B" unit={t("мм")} value={f.B} onChange={set("B")} min={0.1} max={5000} /><NumField label="H" unit={t("мм")} value={f.H} onChange={set("H")} min={0.1} max={5000} /><NumField label={t("t стенки")} unit={t("мм")} value={f.tr} onChange={set("tr")} min={0.1} max={5000} /></>}
        {kind === "ibeam" && <>
          <NumField label="h" unit={t("мм")} value={f.ih} onChange={set("ih")} min={0.1} max={5000} />
          <NumField label="b" unit={t("мм")} value={f.ib} onChange={set("ib")} min={0.1} max={5000} />
          <NumField label={t("s стенки")} unit={t("мм")} value={f.is} onChange={set("is")} min={0.1} max={5000} />
          <NumField label={t("t полки")} unit={t("мм")} value={f.it} onChange={set("it")} min={0.1} max={5000} />
        </>}
        {kind === "gost" && <SelectField label={t("Номер двутавра")} value={beam} onChange={setBeam} testId="calc-beam" options={IBEAMS.map((b) => ({ value: b.no, label: `№${b.no}` }))} />}
        <Segmented label={t("Ось изгиба")} value={axis} onChange={(x) => setAxis(x as "x" | "y")} testId="calc-axis" options={[{ value: "x", label: t("x (горизонтальная)") }, { value: "y", label: "y" }]} />
        <Segmented label={t("Единицы")} value={unit} onChange={(x) => setUnit(x as Unit)} testId="calc-unit" options={[{ value: "mm", label: t("мм⁴") }, { value: "cm", label: t("см⁴") }, { value: "m", label: t("м⁴") }]} />
        <Full>
          <p className="text-xs text-muted">
            {kind === "gost" ? t("Табличные значения: {source}.", { source: t(IBEAM_SOURCE) }) : kind === "ibeam" ? t("Упрощённо: три прямоугольника без уклона полок и скруглений, с теоремой Штейнера.") : t("Швеллер, уголок и тавр — в следующей версии; пока их можно посчитать в Лаборатории.")}
          </p>
        </Full>
        {error && <Full><Warning testId="calc-error">{t(error)}</Warning></Full>}
      </>}
      output={!res ? <Invalid /> : <>
        <div className="grid items-start gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <SectionSketch kind={kind} shape={shape!} res={res} />
          <ResultGrid testId="calc-results">
            <Result strong label={`I${axis}`} value={fmtSig(I / u.I, 4)} unit={t(`${u.label}⁴`)} testId="calc-I" />
            <Result strong label={`W${axis}`} value={fmtSig(W / u.W, 4)} unit={t(`${u.label}³`)} testId="calc-W" />
            <Result label="A" value={fmtSig(res.A / u.A, 4)} unit={t(`${u.label}²`)} testId="calc-A" />
            <Result label={axis === "x" ? "Iy" : "Ix"} value={fmtSig((axis === "x" ? res.Iy : res.Ix) / u.I, 4)} unit={t(`${u.label}⁴`)} testId="calc-I-other" />
            <Result label={axis === "x" ? "Wy" : "Wx"} value={fmtSig((axis === "x" ? res.Wy : res.Wx) / u.W, 4)} unit={t(`${u.label}³`)} />
            <Result label="ix / iy" value={`${fmtSig(res.ix / u.len, 3)} / ${fmtSig(res.iy / u.len, 3)}`} unit={t(u.label)} />
            {res.Ip !== undefined && <Result label="Ip = 2I" value={fmtSig(res.Ip / u.I, 4)} unit={t(`${u.label}⁴`)} testId="calc-Ip" />}
            <Result label={t("Центр тяжести")} value={`${fmt(res.cx / u.len, 3)}; ${fmt(res.cy / u.len, 3)}`} unit={t(u.label)} />
            <Result label={t("Масса 1 м (сталь 7850)")} value={fmt(res.mass, 2)} unit={t("кг/м")} testId="calc-mass" />
          </ResultGrid>
        </div>
        {links && (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link to={links.defl} data-testid="calc-to-deflection" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-text hover:underline">{t("В калькулятор прогиба")}<ArrowRight className="h-4 w-4" /></Link>
            {links.strength && <Link to={links.strength} data-testid="calc-to-strength" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-text hover:underline">{t("В расчёт на прочность")}<ArrowRight className="h-4 w-4" /></Link>}
          </div>
        )}
      </>}
    />
  );
}

/** Схема сечения с центральными осями x и y (масштаб по габариту) */
function SectionSketch({ kind, shape, res }: { kind: Kind; shape: Shape; res: SectionResult }) {
  const box = 120;
  const k = (box - 24) / Math.max(res.width, res.height);
  const w = res.width * k, h = res.height * k;
  const x0 = (box - w) / 2, y0 = (box - h) / 2;
  const fill = "fill-accent/25 stroke-accent";
  let body;
  if (shape.kind === "circle" || shape.kind === "tube") {
    const r = w / 2;
    body = shape.kind === "circle"
      ? <circle cx={box / 2} cy={box / 2} r={r} className={fill} strokeWidth={1.5} />
      : <path fillRule="evenodd" d={`M ${box / 2 - r} ${box / 2} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z M ${box / 2 - r + shape.t * k} ${box / 2} a ${r - shape.t * k} ${r - shape.t * k} 0 1 0 ${2 * (r - shape.t * k)} 0 a ${r - shape.t * k} ${r - shape.t * k} 0 1 0 ${-2 * (r - shape.t * k)} 0 Z`} className={fill} strokeWidth={1.5} />;
  } else if (shape.kind === "rectTube") {
    const tt = shape.t * k;
    body = <path fillRule="evenodd" d={`M ${x0} ${y0} h ${w} v ${h} h ${-w} Z M ${x0 + tt} ${y0 + tt} v ${h - 2 * tt} h ${w - 2 * tt} v ${-(h - 2 * tt)} Z`} className={fill} strokeWidth={1.5} />;
  } else if (shape.kind === "ibeam") {
    const tf = shape.t * k, s = shape.s * k, cx = box / 2;
    body = <path d={`M ${x0} ${y0} h ${w} v ${tf} h ${-(w - s) / 2} v ${h - 2 * tf} h ${(w - s) / 2} v ${tf} h ${-w} v ${-tf} h ${(w - s) / 2} v ${-(h - 2 * tf)} h ${-(w - s) / 2} Z`} className={fill} strokeWidth={1.5} data-cx={cx} />;
  } else body = <rect x={x0} y={y0} width={w} height={h} className={fill} strokeWidth={1.5} />;
  return (
    <svg viewBox={`0 0 ${box} ${box}`} role="img" aria-label={t("Схема сечения с осями")} data-testid="calc-sketch" data-kind={kind} className="h-auto w-full max-w-[9rem] text-muted">
      {body}
      <g className="stroke-current" strokeWidth={0.8} strokeDasharray="5 3">
        <line x1={4} y1={box / 2} x2={box - 4} y2={box / 2} />
        <line x1={box / 2} y1={4} x2={box / 2} y2={box - 4} />
      </g>
      <text x={box - 6} y={box / 2 - 4} textAnchor="end" className="fill-current text-[9px] italic">x</text>
      <text x={box / 2 + 4} y={11} className="fill-current text-[9px] italic">y</text>
    </svg>
  );
}
