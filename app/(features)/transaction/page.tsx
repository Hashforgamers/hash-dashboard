"use client"

import { Suspense } from "react";
import { TransactionTable } from "../../components/transaction-table";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { PageHeader } from "../../components/page-header"
import { HashLoader } from "@/components/ui/hash-loader"
import { SmartInsights } from "@/app/components/smart-insights"

export default function TransactionReportPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell md:h-full">
        <PageHeader title="Transactions" />
        <SmartInsights page="transaction" className="mb-3" />

        <Suspense fallback={<HashLoader label="Loading transactions…" />}>
          <div className="feature-page-content feature-page-content-scroll gaming-panel flex min-h-0">
            <TransactionTable />
          </div>
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
