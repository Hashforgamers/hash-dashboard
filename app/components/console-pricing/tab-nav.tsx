import { Gamepad, IndianRupee, LayoutList, Sparkles, Users } from "lucide-react";
import { PricingTab } from "./types";

interface TabNavProps {
  activeTab: PricingTab;
  setActiveTab: (tab: PricingTab) => void;
  tabButtonBaseClass: string;
  activeTabButtonClass: string;
  inactiveTabButtonClass: string;
}

// Two sections so it is clear what sets the price and what changes it afterwards.
export const PRICING_SECTIONS: { title: string; tabs: { key: PricingTab; label: string; hint: string; icon: typeof IndianRupee }[] }[] = [
  {
    title: "Base price",
    tabs: [
      { key: "default", label: "App & kiosk price", hint: "One price per slot for each device. The app, the kiosk and the desk all charge this unless you make desk rate cards.", icon: IndianRupee },
      { key: "desk", label: "Desk rate cards", hint: "Optional. Different desk prices by TV size, private room, game, group size or session length.", icon: LayoutList },
    ],
  },
  {
    title: "Discounts & extras",
    tabs: [
      { key: "offers", label: "Offers", hint: "Lower prices for a set time, like happy hours or weekends", icon: Sparkles },
      { key: "squad", label: "Group discount", hint: "Money off when friends book several stations together", icon: Users },
      { key: "controllers", label: "Extra controllers", hint: "What gamers pay for each controller beyond the first", icon: Gamepad },
    ],
  },
];
export const PRICING_TABS = PRICING_SECTIONS.flatMap((section) => section.tabs);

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
      <div role="tablist" aria-label="Pricing setup" className="flex w-full flex-wrap items-stretch gap-2">
        {PRICING_SECTIONS.map((section) => (
          <div key={section.title} className="min-w-0 space-y-1">
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{section.title}</p>
            <div className="dashboard-module-tab-group flex items-center gap-1 overflow-x-auto rounded-lg bg-card p-1">
              {section.tabs.map(({ key, label, icon: Icon }) => (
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
          </div>
        ))}
      </div>
      {current && <p className="px-1 text-xs text-muted-foreground">{current.hint}</p>}
    </div>
  );
}
