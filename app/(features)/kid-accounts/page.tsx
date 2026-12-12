import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header";
import { KidAccountsManager } from "../../components/kid-accounts-manager";

export default function KidAccountsPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <PageHeader title="Kid Accounts" description="Players without a phone or email who sign in on this cafe's PCs with a username and password." />
        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <KidAccountsManager />
        </div>
      </div>
    </DashboardLayout>
  );
}
