"use client"

import { Suspense } from "react";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import ManagePassesPage from "../../components/manage-pass";
import { HashLoader } from "@/components/ui/hash-loader"

export default function TransactionReportPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        {/* The component renders its own header (title, summary chips, view toggle) and the list. */}
        <Suspense fallback={<HashLoader label="Loading passes…" />}>
          <ManagePassesPage />
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
