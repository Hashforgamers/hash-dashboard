"use client"

import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import { DashboardContent } from "../../components/dashboard-content"
import { HashLoader } from "@/components/ui/hash-loader"
import { SmartInsights } from "@/app/components/smart-insights"

export default function DashboardPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-transparent lg:overflow-hidden">
        <SmartInsights page="dashboard" className="mb-2 shrink-0" />
        <Suspense fallback={<HashLoader label="Loading front desk…" />}>
          <DashboardContent />
        </Suspense>
      </div>
    </DashboardLayout>
  )
}
