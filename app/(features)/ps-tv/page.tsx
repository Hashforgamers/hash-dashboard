import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import { PsTvHub } from "../../components/ps-tv/ps-tv-hub"
import { HashLoader } from "@/components/ui/hash-loader"

export default function PsTvPage() {
  return (
    <DashboardLayout>
      <div className="dashboard-module dashboard-page-shell">
        <Suspense fallback={<HashLoader label="Loading PS TV…" />}><PsTvHub /></Suspense>
      </div>
    </DashboardLayout>
  )
}
