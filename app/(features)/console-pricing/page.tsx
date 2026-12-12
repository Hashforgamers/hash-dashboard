import ConsolePricing from "../../components/console-pricing";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"
import { SmartInsights } from "@/app/components/smart-insights"

export default function ManageConsolePricing() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <PageHeader title="Pricing & Offers" />
        <SmartInsights page="console-pricing" className="mb-3" />

        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <ConsolePricing />
        </div>
      </div>
    </DashboardLayout>
  );
}
