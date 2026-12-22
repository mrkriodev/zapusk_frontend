import { useId, type ReactNode } from "react";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { t } from "../../../i18n/i18n";
import { Tex } from "../../../spravochnik/markdown";
import { fmt, numIn } from "./num";
import SelectBox from "../../../components/SelectBox";

/** Общие поля и вывод калькуляторов справочника. */

const fieldBase = "w-full min-w-0 rounded-xl bg-card px-3 py-2 text-[15px] text-ink ring-1 ring-line-strong outline-none transition-shadow focus:ring-2 focus:ring-accent";

type NumFieldProps = {
  label: ReactNode;
  unit?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  min: number;
  max: number;
  testId?: string;
  hint?: ReactNode;
  disabled?: boolean;
};

export function NumField({ label, unit, value, onChange, min, max, testId, hint, disabled }: NumFieldProps) {
  const id = useId();
  const bad = !disabled && numIn(value, min, max) === null;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-ink-2">{label}{unit ? <span className="text-muted">, {unit}</span> : null}</label>
      <input id={id} inputMode="decimal" autoComplete="off" value={value} disabled={disabled} data-testid={testId}
        aria-invalid={bad || undefined} aria-describedby={bad ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`${fieldBase} ${bad ? "ring-danger focus:ring-danger" : ""} disabled:opacity-60`} />
      {bad ? (
        <p id={`${id}-err`} className="mt-1 text-xs text-danger">{t("Допустимо от {min} до {max}", { min: fmt(min, 4), max: fmt(max, 4) })}</p>
      ) : hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

type Option = { value: string; label: string };

export function SelectField({ label, value, onChange, options, testId }: { label: ReactNode; value: string; onChange: (v: string) => void; options: Option[]; testId?: string }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-ink-2">{label}</label>
      <SelectBox id={id} value={value} data-testid={testId} onChange={(e) => onChange(e.target.value)} variant="compact" className="!h-10 sm:!text-[15px]">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </SelectBox>
    </div>
  );
}

/** Переключатель из 2–4 вариантов */
export function Segmented({ label, value, onChange, options, testId }: { label: ReactNode; value: string; onChange: (v: string) => void; options: Option[]; testId?: string }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 block text-sm text-ink-2">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-xl bg-panel-2 p-1 ring-1 ring-line/70" data-testid={testId}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
            className={`min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${value === o.value ? "bg-card font-medium text-ink shadow-sm ring-1 ring-line/70" : "text-muted hover:text-ink"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ResultGrid({ children, testId }: { children: ReactNode; testId?: string }) {
  return <dl data-testid={testId} className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">{children}</dl>;
}

export function Result({ label, value, unit, testId, strong }: { label: ReactNode; value: ReactNode; unit?: ReactNode; testId?: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 tabular-nums text-ink ${strong ? "text-xl font-semibold" : "text-[15px] font-medium"}`}>
        <span data-testid={testId}>{value}</span>{unit ? <span className="ml-1 text-sm font-normal text-muted">{unit}</span> : null}
      </dd>
    </div>
  );
}

/** Итог проверки: проходит / не проходит */
export function Verdict({ ok, children, testId }: { ok: boolean | null; children: ReactNode; testId?: string }) {
  if (ok === null) return null;
  return (
    <p data-testid={testId} data-ok={ok} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[15px] font-medium ${ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
      {ok ? <CircleCheck className="h-4 w-4 shrink-0" strokeWidth={2} /> : <CircleAlert className="h-4 w-4 shrink-0" strokeWidth={2} />}
      <span>{children}</span>
    </p>
  );
}

export function Warning({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p role="note" data-testid={testId} className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-ink-2 ring-1 ring-warning/30">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} />
      <span>{children}</span>
    </p>
  );
}

export function Formula({ tex, testId }: { tex: string; testId?: string }) {
  return (
    <div data-testid={testId} className="overflow-x-auto rounded-xl bg-panel-2 px-3 py-1 text-ink ring-1 ring-line/70">
      <Tex tex={tex} display />
    </div>
  );
}

/** Рамка калькулятора: поля слева, результат справа (на мобильном — друг под другом) */
export function CalcFrame({ title, testId, inputs, output }: { title: string; testId: string; inputs: ReactNode; output: ReactNode }) {
  return (
    <section data-testid={testId} aria-label={title} className="mt-6 rounded-2xl bg-panel p-4 ring-1 ring-line/70 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">{title}</h2>
      <p className="mt-1 text-sm text-muted">{t("Расчёт выполняется в браузере, данные никуда не отправляются.")}</p>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-3 sm:grid-cols-2">{inputs}</div>
        <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-line/70" aria-live="polite">{output}</div>
      </div>
    </section>
  );
}

export const Full = ({ children }: { children: ReactNode }) => <div className="min-w-0 sm:col-span-2">{children}</div>;

export function Invalid() {
  return <p data-testid="calc-invalid" className="text-sm text-muted">{t("Проверьте исходные данные: поля с ошибкой выделены.")}</p>;
}
