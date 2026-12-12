import { Suspense } from "react";
import { KnowYourGamers } from "../../components/know-your-gamers";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"
import { HashLoader } from "@/components/ui/hash-loader"
import { SmartInsights } from "@/app/components/smart-insights"

export default function ManageKnowYourGamers() {
  return (
    <DashboardLayout>
      <div className="feature-page-shell">
        <PageHeader title="Gamers" />
        <SmartInsights page="know-your-gamers" className="mb-3" />

        <Suspense fallback={<HashLoader label="Loading gamers…" />}>
          <div className="feature-page-content feature-page-content-scroll gaming-panel">
            <KnowYourGamers />
          </div>
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
