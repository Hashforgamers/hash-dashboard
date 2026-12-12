"use client";

import { Suspense } from "react";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { InstagramManager } from "../../components/instagram-manager";
import { HashLoader } from "@/components/ui/hash-loader"

export default function InstagramPage() {
  return (
    <DashboardLayout contentScroll="contained">
      <div className="feature-page-shell">
        <Suspense fallback={<HashLoader label="Loading Instagram…" />}>
          <InstagramManager />
        </Suspense>
      </div>
    </DashboardLayout>
  );
}
