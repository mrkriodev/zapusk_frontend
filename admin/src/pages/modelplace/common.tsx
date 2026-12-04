import { NavLink } from "react-router-dom";

export function ModelplaceTabs() {
  const tabs: [string, string, boolean?][] = [
    ["/modelplace", "Опубликованные", true],
    ["/modelplace/requests", "Запросы на покупку"],
    ["/modelplace/licenses", "Лицензии"],
  ];
  return (
    <nav aria-label="Моделплейс" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1">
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

export const textareaCls =
  "w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-accent/20";
