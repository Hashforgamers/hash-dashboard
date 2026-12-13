import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import ManageExtraServices from "../../components/manageextra-service"
import { HashLoader } from "@/components/ui/hash-loader"

export default function ManageExtraServicePage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        {/* The component renders its own header (title, summary chips, search) and the scrolling list. */}
        <Suspense fallback={<HashLoader label="Loading Food & Extras…" />}>
          <ManageExtraServices />
        </Suspense>
      </div>
    </DashboardLayout>
  )
}
