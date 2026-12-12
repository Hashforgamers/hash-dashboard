import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import { PcKioskHub } from "../../components/pc-manage/pc-kiosk-hub"

export default function PcKioskPage() {
  return (
    <DashboardLayout>
      <div className="dashboard-module dashboard-page-shell">
        <Suspense fallback={<p role="status" className="p-4 text-sm">Loading PC Kiosk…</p>}><PcKioskHub /></Suspense>
      </div>
    </DashboardLayout>
  )
}
