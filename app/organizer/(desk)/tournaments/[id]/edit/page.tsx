"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useHost } from "@/app/components/organizer/shell";
import { OrganizerTournamentForm } from "@/app/components/organizer/tournament-form";
import { Empty, problem } from "@/app/components/organizer/ui";
import { PageHeader } from "@/app/components/page-header";
import { HashLoader } from "@/components/ui/hash-loader";
import { hostApi, type HostDetail } from "@/lib/organizer-api";
import { hostFormFromEvent } from "@/lib/organizer-setup";

export default function EditTournament() {
  const id = useParams().id as string;
  const router = useRouter();
  const { me, can } = useHost();
  const [detail, setDetail] = useState<HostDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { hostApi<HostDetail>(`/tournaments/${id}`).then(setDetail, (cause) => setError(problem(cause))); }, [id]);

  if (error) return <Empty>{error}</Empty>;
  if (!detail) return <div className="py-16"><HashLoader label="Opening tournament…" /></div>;
  if (!can("manager") || me.organizer.status === "suspended" || detail.event.status === "canceled") return <Empty>You cannot change this tournament.</Empty>;
  const back = () => router.push(`/organizer/tournaments/${id}`);
  return (
    <>
      <PageHeader title={`Edit ${detail.event.title}`} />
      <OrganizerTournamentForm initial={hostFormFromEvent(detail.event)} status={detail.event.status === "draft" ? "draft" : "live"} hostStatus={me.organizer.status}
        hasEntries={detail.registrations.some((r) => r.status !== "canceled")} drawn={detail.matches.length + detail.stages.length > 0} onCancel={back}
        onSave={async (payload) => {
          await hostApi(`/tournaments/${id}`, "PATCH", payload);
          toast.success(payload.status === "published" ? "Entries are open" : "Saved");
          back();
        }} />
    </>
  );
}
