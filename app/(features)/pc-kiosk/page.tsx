import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import { PcKioskHub } from "../../components/pc-manage/pc-kiosk-hub"
import { HashLoader } from "@/components/ui/hash-loader"

export default function PcKioskPage() {
  return (
    <DashboardLayout>
      <div className="dashboard-module dashboard-page-shell">
        <Suspense fallback={<HashLoader label="Loading PC kiosk…" />}><PcKioskHub /></Suspense>
      </div>
    </DashboardLayout>
  )
}
