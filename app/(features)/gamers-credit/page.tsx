import GamersCreditControl from "../../components/gamers-credit-control";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"
import { SmartInsights } from "@/app/components/smart-insights"

export default function GamersCreditPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <PageHeader title="Gamers Credit" />
        <SmartInsights page="gamers-credit" className="mb-3" />
        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <GamersCreditControl />
        </div>
      </div>
    </DashboardLayout>
  );
}
