import { Suspense } from "react";
import { KnowYourGamers } from "../../components/know-your-gamers";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"
import { HashLoader } from "@/components/ui/hash-loader"

export default function ManageKnowYourGamers() {
  return (
    <DashboardLayout>
      <div className="feature-page-shell">
        <PageHeader title="Gamers" />

        <Suspense fallback={<HashLoader label="Loading gamers…" />}>
          <div className="feature-page-content feature-page-content-scroll gaming-panel">
            <KnowYourGamers />
          </div>
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
