import { Suspense } from "react";
import { ManageGamingConsole } from "../../components/manage-gaming-console";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { HashLoader } from "@/components/ui/hash-loader"

export default function ManageGamingConsolePage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="dashboard-module dashboard-page-shell h-full">
        {/* <h1 className="text-3xl font-semibold">Manage Gaming Console</h1> */}

        <Suspense fallback={<HashLoader label="Loading stations…" />}><ManageGamingConsole /></Suspense>
      </div>
    </DashboardLayout>
  );
}
