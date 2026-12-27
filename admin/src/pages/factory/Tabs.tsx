import { useNavigate } from "react-router-dom";
import { useSession } from "../../session";
import { canAccess } from "../../roles";
import { FACTORY_AGENTS_ENABLED } from "../../factoryAgents";

export type FactoryTab = "queue" | "orgs" | "agents";

/** Вкладки раздела «Фабрика»: заявки, организации, агенты фабрикантов */
export default function FactoryTabs({ active, onSelect }: { active: FactoryTab; onSelect?: (t: "queue" | "orgs") => void }) {
  const navigate = useNavigate();
  const { me } = useSession();
  const tabs: [FactoryTab, string][] = [
    ...(canAccess(me?.roles, "factory") ? ([["queue", "Заявки"], ["orgs", "Организации"]] as [FactoryTab, string][]) : []),
    ...(FACTORY_AGENTS_ENABLED && canAccess(me?.roles, "factory_agents") ? ([["agents", "Агенты фабрикантов"]] as [FactoryTab, string][]) : []),
  ];
  if (tabs.length < 2) return null;
  return (
    <div role="tablist" aria-label="Разделы Фабрики" className="thin-scroll mb-4 flex max-w-full gap-1 overflow-x-auto rounded-full bg-panel-2 p-1 sm:inline-flex">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          role="tab"
          type="button"
          aria-selected={active === id}
          onClick={() => {
            if (id === "agents") navigate("/factory/agents");
            else if (onSelect) onSelect(id);
            else navigate(id === "queue" ? "/factory" : "/factory?tab=orgs");
          }}
          className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${active === id ? "bg-card text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
