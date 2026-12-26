import { Suspense } from "react";
import { MyAccount } from "../../components/my-account";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"

export default function MyAccountPage() {
  return (
    <DashboardLayout contentScroll="page">
      <div className="feature-page-shell account-scope">
        <PageHeader title="Settings" />

        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <Suspense><MyAccount /></Suspense>
        </div>
      </div>
    </DashboardLayout>
  );
}
