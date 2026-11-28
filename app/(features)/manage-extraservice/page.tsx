import { Suspense } from "react"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import ManageExtraServices from "../../components/manageextra-service"

export default function ManageExtraServicePage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        {/* The component renders its own header (title, summary chips, search) and the scrolling list. */}
        <Suspense fallback={<div className="feature-page-content feature-page-content-scroll" />}>
          <ManageExtraServices />
        </Suspense>
      </div>
    </DashboardLayout>
  )
}
