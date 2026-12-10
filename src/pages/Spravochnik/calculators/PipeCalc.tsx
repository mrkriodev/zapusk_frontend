import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { getLang, t } from "../../../i18n/i18n";
import { PA_PER_M_WATER, pipeLoss, WATER_20 } from "../../../spravochnik/calc/pipe";
import { CalcFrame, Formula, Full, Invalid, NumField, Result, ResultGrid, Segmented, SelectField, Warning } from "./ui";
import { fmt, fmtSig, numIn, parseNum, texNum } from "./num";
import type { CalcProps } from "./types";

/**
 * Потери давления в трубопроводе (ТЗ: черновик 03). Среды: вода 20 °C или своя (ρ, ν) — свойства воды при других
 * температурах и воздуха в материале не приведены. Шероховатость — значения из таблицы материала.
 */

/** Индексы Δp в формулах: по-русски тр и м, на en/zh — fr и loc (как в переводах статьи) */
const subs = () => (getLang() === "ru" ? { friction: "тр", local: "м" } : { friction: "fr", local: "loc" });

const ROUGHNESS = [
  { value: "welded", label: "Сталь сварная новая, 0,05 мм", d: "0.05" },
  { value: "seamless", label: "Сталь бесшовная новая, 0,02–0,05 мм", d: "0.03" },
  { value: "used", label: "Сталь после эксплуатации, 0,15–0,3 мм", d: "0.2" },
  { value: "custom", label: "Своё значение", d: "" },
];

type Row = { id: number; count: string; zeta: string };
let rowId = 0;

export default function PipeCalc({ onLabVars }: CalcProps) {
  const [medium, setMedium] = useState<"water20" | "custom">("water20");
  const [rho, setRho] = useState(String(WATER_20.rho));
  const [nu, setNu] = useState(String(WATER_20.nu * 1e6));
  const [by, setBy] = useState<"Q" | "v">("Q");
  const [Q, setQ] = useState("5");
  const [vIn, setVIn] = useState("1");
  const [d, setD] = useState("50");
  const [L, setL] = useState("100");
  const [rough, setRough] = useState("welded");
  const [delta, setDelta] = useState("0.05");
  const [rows, setRows] = useState<Row[]>([]);

  const vals = {
    rho: medium === "water20" ? WATER_20.rho : numIn(rho, 0.1, 2000),
    nu: medium === "water20" ? WATER_20.nu * 1e6 : numIn(nu, 0.01, 10000),
    flow: by === "Q" ? numIn(Q, 0.001, 1e5) : numIn(vIn, 0.01, 50),
    d: numIn(d, 1, 2000),
    L: numIn(L, 0.1, 1e5),
    delta: numIn(delta, 0, 5),
  };
  const rowsOk = rows.every((r) => numIn(r.count, 0, 1000) !== null && numIn(r.zeta, 0, 50) !== null);
  const zetaSum = rows.reduce((s, r) => s + (parseNum(r.count) || 0) * (parseNum(r.zeta) || 0), 0);
  const valid = Object.values(vals).every((x) => x !== null) && rowsOk;

  const res = useMemo(() => valid ? pipeLoss({
    rho: vals.rho!, nu: vals.nu! * 1e-6, d: vals.d!, L: vals.L!, roughness: vals.delta!, zetaSum,
    ...(by === "Q" ? { Q: vals.flow! } : { v: vals.flow! }),
  }) : null, [valid, vals.rho, vals.nu, vals.d, vals.L, vals.delta, vals.flow, by, zetaSum]);

  useEffect(() => {
    if (!res) return;
    onLabVars?.([
      // на языке статьи; ключи {…} — те же, что в lab_prompt её перевода
      [t("{среда}"), medium === "water20" ? t("вода 20 °C") : `ρ = ${rho} ${t("кг/м³")}, ν = ${nu} ${t("мм²/с")}`],
      ["{Q}", `${fmtSig(res.Q, 4)} ${t("м³/ч")}`],
      [t("{участки с длинами и диаметрами}"), t("труба d = {d} мм (внутренний), L = {L} м, Δ = {delta} мм", { d, L, delta })],
      ...(rows.length ? [[t("{список}"), rows.map((r) => `${r.count} ${t("шт.")} ζ = ${r.zeta}`).join("; ")] as [string, string]] : []),
    ]);
  }, [res, medium, rho, nu, d, L, delta, rows, onLabVars]);

  const SUB = subs();
  const regimeLabel = res ? { laminar: t("ламинарный"), transition: t("переходный"), turbulent: t("турбулентный") }[res.regime] : "";

  return (
    <CalcFrame title={t("Калькулятор потерь давления в трубе")} testId="calc-pipe"
      inputs={<>
        <SelectField label={t("Среда")} value={medium} onChange={(x) => setMedium(x as "water20" | "custom")} testId="calc-medium"
          options={[{ value: "water20", label: t("Вода 20 °C") }, { value: "custom", label: t("Своя среда (ρ, ν)") }]} />
        <Segmented label={t("Задать")} value={by} onChange={(x) => setBy(x as "Q" | "v")} testId="calc-by"
          options={[{ value: "Q", label: t("Расход Q") }, { value: "v", label: t("Скорость v") }]} />
        <NumField label="ρ" unit={t("кг/м³")} value={medium === "water20" ? String(WATER_20.rho) : rho} onChange={setRho} min={0.1} max={2000} disabled={medium === "water20"} />
        <NumField label="ν" unit={t("мм²/с")} value={medium === "water20" ? String(WATER_20.nu * 1e6) : nu} onChange={setNu} min={0.01} max={10000} disabled={medium === "water20"} />
        {by === "Q"
          ? <NumField label="Q" unit={t("м³/ч")} value={Q} onChange={setQ} min={0.001} max={1e5} testId="calc-Q-in" />
          : <NumField label="v" unit={t("м/с")} value={vIn} onChange={setVIn} min={0.01} max={50} testId="calc-v-in" />}
        <NumField label={t("d внутренний")} unit={t("мм")} value={d} onChange={setD} min={1} max={2000} testId="calc-d" />
        <NumField label="L" unit={t("м")} value={L} onChange={setL} min={0.1} max={1e5} testId="calc-L" />
        <Full><SelectField label={t("Шероховатость Δ")} value={rough} testId="calc-rough"
          onChange={(x) => { setRough(x); const p = ROUGHNESS.find((r) => r.value === x); if (p?.d) setDelta(p.d); }}
          options={ROUGHNESS.map((r) => ({ value: r.value, label: t(r.label) }))} /></Full>
        <NumField label="Δ" unit={t("мм")} value={delta} onChange={(x) => { setDelta(x); setRough("custom"); }} min={0} max={5} testId="calc-delta" />
        <Full>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-sm text-ink-2">{t("Местные сопротивления")}</span>
            <button type="button" data-testid="calc-add-zeta" onClick={() => setRows((r) => [...r, { id: ++rowId, count: "1", zeta: "0.3" }])}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium text-accent-text ring-1 ring-line-strong hover:bg-panel-3">
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />{t("Добавить")}
            </button>
          </div>
          {rows.length === 0 && <p className="text-xs text-muted">{t("Нет. Добавьте отводы, задвижки и т. п.: количество и коэффициент ζ.")}</p>}
          <div className="grid gap-2">
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <NumField label={t("Кол-во")} unit={t("шт.")} value={r.count} min={0} max={1000} onChange={(x) => setRows((rs) => rs.map((y) => (y.id === r.id ? { ...y, count: x } : y)))} />
                <NumField label="ζ" value={r.zeta} min={0} max={50} onChange={(x) => setRows((rs) => rs.map((y) => (y.id === r.id ? { ...y, zeta: x } : y)))} />
                <button type="button" aria-label={t("Удалить")} onClick={() => setRows((rs) => rs.filter((y) => y.id !== r.id))}
                  className="mb-0.5 rounded-lg p-2 text-muted hover:bg-panel-3 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </Full>
      </>}
      output={!res ? <Invalid /> : <>
        <ResultGrid testId="calc-results">
          <Result label={t("Скорость v")} value={fmt(res.v, 3)} unit={t("м/с")} testId="calc-v" />
          {by === "v" && <Result label={t("Расход Q")} value={fmtSig(res.Q, 4)} unit={t("м³/ч")} />}
          <Result label="Re" value={fmt(res.Re, 0)} testId="calc-Re" />
          <Result label={t("Режим")} value={regimeLabel} testId="calc-regime" />
          <Result label="λ" value={fmt(res.lambda, 4)} unit={res.Re < 2300 ? "64/Re" : t("Колбрук")} testId="calc-lambda" />
          <Result label={t("Δp трения")} value={fmt(res.dpFriction / 1e3, 2)} unit={t("кПа")} testId="calc-dp-fr" />
          <Result label={t("Δp местные")} value={fmt(res.dpLocal / 1e3, 2)} unit={t("кПа")} testId="calc-dp-loc" />
          <Result strong label={t("Δp общая")} value={fmt(res.dp / 1e3, 2)} unit={t("кПа")} testId="calc-dp" />
          <Result label={t("То же")} value={`${fmt(res.dp, 0)} ${t("Па")} · ${fmt(res.dp / 1e5, 4)} ${t("бар")}`} />
          <Result label={t("Напор")} value={fmt(res.dp / PA_PER_M_WATER, 2)} unit={t("м вод. ст.")} testId="calc-head" />
          <Result label={t("На 1 м трубы")} value={fmt(res.perMeter, 1)} unit={t("Па/м")} testId="calc-per-m" />
        </ResultGrid>
        {res.regime === "transition" && <Warning testId="calc-transition">{t("Переходная зона (2300 ≤ Re ≤ 4000), результат ненадёжен.")}</Warning>}
        <Formula testId="calc-formula" tex={`\\begin{aligned}\\mathrm{Re} &= \\dfrac{v d}{\\nu} = ${texNum(res.Re, 5)} \\\\ \\lambda &= ${texNum(res.lambda, 3)} \\\\ \\Delta p_{${SUB.friction}} &= \\lambda\\,\\dfrac{L}{d}\\,\\dfrac{\\rho v^2}{2} = ${texNum(res.dpFriction, 4)}\\ \\text{${t("Па")}}\\end{aligned}`} />
        {zetaSum > 0 && <Formula tex={`\\begin{aligned}\\Delta p_{${SUB.local}} &= \\textstyle\\sum\\zeta\\,\\dfrac{\\rho v^2}{2} \\\\ &= ${texNum(zetaSum, 3)}\\cdot ${texNum(((vals.rho ?? 0) * res.v ** 2) / 2, 4)} = ${texNum(res.dpLocal, 4)}\\ \\text{${t("Па")}}\\end{aligned}`} />}
        <p className="text-xs text-muted">{t("Несжимаемая среда, круглая труба постоянного сечения. Для газа при потерях больше 10 % от абсолютного давления нужен расчёт сжимаемого течения.")}</p>
      </>}
    />
  );
}
