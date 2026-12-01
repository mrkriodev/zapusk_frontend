import { ROLES } from "../roles";
import type { Role } from "../types";

export default function RoleChecks({ value, onChange, disabled }: { value: Role[]; onChange: (roles: Role[]) => void; disabled?: boolean }) {
  const toggle = (r: Role) => onChange(value.includes(r) ? value.filter((x) => x !== r) : [...value, r]);
  return (
    <fieldset className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" disabled={disabled}>
      <legend className="sr-only">Роли</legend>
      {ROLES.map((r) => {
        const on = value.includes(r.id);
        return (
          <label key={r.id} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors ${on ? "border-accent/50 bg-accent-soft text-ink" : "border-line bg-card text-ink-2 hover:bg-panel"}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" checked={on} onChange={() => toggle(r.id)} />
            <span className="min-w-0">
              <span className="block leading-snug">{r.label}</span>
              <span className="block font-mono text-[11px] text-muted">{r.id}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
