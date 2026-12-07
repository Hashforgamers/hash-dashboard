import { Gamepad, IndianRupee, Sparkles, Users } from "lucide-react";
import { PricingTab } from "./types";

interface TabNavProps {
  activeTab: PricingTab;
  setActiveTab: (tab: PricingTab) => void;
  tabButtonBaseClass: string;
  activeTabButtonClass: string;
  inactiveTabButtonClass: string;
}

// Plain names, with one line that says what each tab is for.
export const PRICING_TABS: { key: PricingTab; label: string; hint: string; icon: typeof IndianRupee }[] = [
  { key: "default", label: "Prices", hint: "What each device costs per slot, and how staff charge at the desk", icon: IndianRupee },
  { key: "offers", label: "Offers", hint: "Lower prices for a set time, like happy hours or weekends", icon: Sparkles },
  { key: "squad", label: "Group discount", hint: "Money off when friends book several stations together", icon: Users },
  { key: "controllers", label: "Extra controllers", hint: "What gamers pay for each controller beyond the first", icon: Gamepad },
];

export function ConsolePricingTabNav({
  activeTab,
  setActiveTab,
  tabButtonBaseClass,
  activeTabButtonClass,
  inactiveTabButtonClass,
}: TabNavProps) {
  const current = PRICING_TABS.find((tab) => tab.key === activeTab);
  return (
    <div className="shrink-0 space-y-1.5">
      <div role="tablist" aria-label="Pricing setup" className="dashboard-module-tab-group flex w-full items-center gap-1 overflow-x-auto rounded-lg p-1 bg-card">
        {PRICING_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            role="tab"
            aria-selected={activeTab === key}
            aria-pressed={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`${tabButtonBaseClass} ${activeTab === key ? activeTabButtonClass : inactiveTabButtonClass}`}
          >
            <Icon className="icon-md" />
            {label}
          </button>
        ))}
      </div>
      {current && <p className="px-1 text-xs text-muted-foreground">{current.hint}</p>}
    </div>
  );
}
