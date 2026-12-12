"use client"

import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import { DashboardContent } from "../../components/dashboard-content"
import { DashboardSkeleton } from "@/components/ui/section-skeleton"

export default function DashboardPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-transparent lg:overflow-hidden">
        <Suspense fallback={<DashboardSkeleton />}>
          <DashboardContent />
        </Suspense>
      </div>
    </DashboardLayout>
  )
}
