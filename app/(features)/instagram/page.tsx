"use client";

import { Suspense } from "react";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { InstagramManager } from "../../components/instagram-manager";

export default function InstagramPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <Suspense fallback={null}>
          <InstagramManager />
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
