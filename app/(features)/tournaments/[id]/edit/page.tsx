"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { PageHeader } from "@/app/components/page-header";
import { TournamentForm } from "@/app/components/tournament/form";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { Button } from "@/components/ui/button";
import { HashLoader } from "@/components/ui/hash-loader";
import { useEventsToken } from "@/hooks/useEventsToken";
import { getTournamentDetail, updateEvent, type TournamentDetail } from "@/lib/event-api";
import { formFromEvent } from "@/lib/tournament-setup";

export default function EditTournamentPage() {
  const router = useRouter();
  const id = useParams().id as string;
  const { vendorId, bumpModuleVersion } = useDashboardData();
  const { token, error: tokenError } = useEventsToken(vendorId);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    let stale = false;
    getTournamentDetail(token, id)
      .then((d) => { if (!stale) setDetail(d); })
      .catch((e) => { if (!stale) setError(e instanceof Error ? e.message : "Could not open this tournament."); });
    return () => { stale = true; };
  }, [token, id]);

  const back = () => router.push(`/tournaments/${id}`);
  const event = detail?.event;
  return (
    <DashboardLayout>
      <div className="flex-1">
        <PageHeader title="Edit tournament" />
        {event ? (
          <TournamentForm initial={formFromEvent(event)} token={token} mode="edit" onCancel={back}
            banner={event.banner_image_url ? { url: event.banner_image_url, publicId: event.banner_public_id || null } : null}
            hasEntries={detail.registrations.some((r) => r.status !== "canceled")} hasBracket={detail.matches.length > 0}
            onSave={async (payload) => {
              await updateEvent(token!, id, payload);
              if (vendorId) bumpModuleVersion(`tournaments:${vendorId}`);
              back();
            }} />
        ) : error || tokenError ? (
          <div className="py-16 text-center"><p className="mb-3 text-[13px] text-red-300">{error || tokenError}</p><Button variant="outline" onClick={back}>Back</Button></div>
        ) : <div className="flex justify-center py-16"><HashLoader label="Opening…" /></div>}
      </div>
    </DashboardLayout>
  );
}
