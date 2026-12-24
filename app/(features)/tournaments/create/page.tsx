"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { PageHeader } from "@/app/components/page-header";
import { TournamentForm } from "@/app/components/tournament/form";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { HashLoader } from "@/components/ui/hash-loader";
import { useEventsToken } from "@/hooks/useEventsToken";
import { createEvent, getEvent, type EventPayload } from "@/lib/event-api";
import { emptyForm, formFromEvent, type TournamentForm as FormValues } from "@/lib/tournament-setup";

export default function CreateTournamentPage() {
  const router = useRouter();
  const { vendorId, bumpModuleVersion } = useDashboardData();
  const { token, error: tokenError } = useEventsToken(vendorId);
  const [initial, setInitial] = useState<FormValues | null>(null);

  // /tournaments/create?from=<id> starts from an earlier tournament ("Run it again").
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get("from");
    if (!from) return setInitial(emptyForm());
    if (!token) return;
    let stale = false;
    getEvent(token, from)
      .then((event) => { if (!stale) setInitial(formFromEvent(event, true)); })
      .catch(() => { if (!stale) setInitial(emptyForm()); });
    return () => { stale = true; };
  }, [token]);

  return (
    <DashboardLayout>
      <div className="flex-1">
        <PageHeader title="Create tournament" />
        {tokenError && <p role="alert" className="mb-3 text-[13px] text-red-300">{tokenError}</p>}
        {initial ? (
          <TournamentForm initial={initial} token={token} mode="create" onCancel={() => router.push("/tournaments")}
            onSave={async (payload, status) => {
              const { id } = await createEvent(token!, { ...payload, status, visibility: true } as EventPayload);
              if (vendorId) bumpModuleVersion(`tournaments:${vendorId}`);
              router.push(`/tournaments/${id}${status === "published" ? "?tab=share" : ""}`);
            }} />
        ) : <div className="flex justify-center py-16"><HashLoader label="Opening…" /></div>}
      </div>
    </DashboardLayout>
  );
}
