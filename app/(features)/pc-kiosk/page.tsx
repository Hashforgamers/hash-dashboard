"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { KioskPcSettings, type KioskTab } from "../../components/kiosk-pc-settings";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { HashLoader } from "@/components/ui/hash-loader"

// PC Kiosk now lives in the main nav (it used to be Settings > PC Kiosk).
// The PC management work replaces this page with tabs for PCs, Games and Screens;
// until then it shows the kiosk settings, honouring ?tab=<kiosk tab>.
const KIOSK_TABS: KioskTab[] = ["session", "screensaver", "launchers", "games", "troubleshoot", "health"];

function PcKioskContent() {
  const { vendorId } = useDashboardData();
  const requested = useSearchParams().get("tab") as KioskTab | null;
  const initialTab = requested && KIOSK_TABS.includes(requested) ? requested : "session"; // ?tab=settings and unknown tabs open Session end
  return <KioskPcSettings key={initialTab} vendorId={vendorId ? Number(vendorId) : null} initialTab={initialTab} />;
}

export default function PcKioskPage() {
  return (
    <DashboardLayout contentScroll="page">
      <div className="feature-page-shell">
        <div className="feature-page-content feature-page-content-scroll gaming-panel">
          <Suspense fallback={<HashLoader label="Loading PC kiosk…" />}>
            <PcKioskContent />
          </Suspense>
        </div>
      </div>
    </DashboardLayout>
  );
}
