import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { PowerOff } from "lucide-react";
import type { CreditMode } from "../../credits";
import { Badge, Card } from "../../components/ui";

export function ModeBadge({ mode }: { mode: CreditMode }) {
  return mode === "shadow" ? (
    <Badge tone="warning" title="Теневой учёт: запись для калибровки цен, с баланса ничего не ушло">теневая</Badge>
  ) : (
    <Badge tone="success" title="Настоящая запись: меняет баланс счёта">live</Badge>
  );
}

/** Учёт выключен (CREDITS_LEDGER = 0): журнал пустой, начислять нельзя */
export function LedgerOff() {
  return (
    <Card>
      <div className="flex items-start gap-3" data-testid="credits-off">
        <PowerOff className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
        <div className="min-w-0 text-sm">
          <p className="font-medium text-ink">Учёт кредитов выключен</p>
          <p className="mt-1 text-ink-2">
            Флаг <code className="rounded bg-panel-2 px-1">CREDITS_LEDGER</code> выключен на сервере: журнал не пишется, начисление недоступно. Раздел заработает сам,
            когда флаг включат.
          </p>
        </div>
      </div>
    </Card>
  );
}

export function CreditsTabs() {
  const tabs: [string, ReactNode, boolean?][] = [
    ["/credits", "Журнал", true],
    ["/credits/grant", "Начисление"],
    ["/credits/reconcile", "Сверка"],
  ];
  return (
    <nav aria-label="Кредиты" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1">
      {tabs.map(([to, label, end]) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
              isActive ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
