"use client"

import { Suspense } from "react";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import ManagePassesPage from "../../components/manage-pass";

export default function TransactionReportPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        {/* The component renders its own header (title, summary chips, view toggle) and the list. */}
        <Suspense fallback={<div className="feature-page-content feature-page-content-scroll" />}>
          <ManagePassesPage />
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
