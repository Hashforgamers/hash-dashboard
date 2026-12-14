import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header";
import { GamersTabs } from "../../components/gamers-tabs";
import { KidAccountsManager } from "../../components/kid-accounts-manager";

export default function KidAccountsPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <PageHeader title="Gamers" description="Kid accounts: players without a phone or email who sign in on this cafe's PCs with a username and password." tabs={<GamersTabs />} />
        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <KidAccountsManager />
        </div>
      </div>
    </DashboardLayout>
  );
}
