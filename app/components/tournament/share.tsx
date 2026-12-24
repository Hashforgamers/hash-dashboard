"use client";

import { useMemo } from "react";
import { Copy, Download, ExternalLink, FileText, Printer, Share2 } from "lucide-react";
import { toast } from "sonner";
import { readCafeName } from "@/app/components/cafe-booking-link";
import { Button } from "@/components/ui/button";
import {
  QR_SOURCE, SHARE_SOURCE, WEBSITE_URL, canvasToPdfBlob, canvasToPngBlob, downloadBlob, fileSafeName, printCanvas, renderQrCanvas,
} from "@/lib/booking-poster";
import type { EventItem } from "@/lib/event-api";
import { encodeQr, qrSvgPath } from "@/lib/qr-code";
import { loadLogos, renderCupPoster } from "@/lib/tournament-poster";
import { cupPath, gameLabel, prizeText, rupees } from "@/lib/tournament-setup";

/** `host` is the esports organizer; without it the tournament belongs to the cafe `vendorId`. */
export function ShareTab({ event, vendorId, host }: { event: EventItem; vendorId: number | null; host?: string }) {
  const url = `${WEBSITE_URL}${cupPath(event.id)}`;
  const shareUrl = `${url}?${new URLSearchParams(SHARE_SOURCE)}`;
  const qrUrl = `${url}?${new URLSearchParams(QR_SOURCE)}`;
  const qr = useMemo(() => encodeQr(qrUrl, "Q"), [qrUrl]);
  if (event.status === "draft") return <p className="py-10 text-center text-[13px] text-muted-foreground">Publish the tournament to get its link, QR and poster.</p>;

  const when = new Date(event.start_at).toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  const solo = (event.max_team_size || 1) === 1;
  const entry = event.registration_fee ? `Entry ${rupees(event.registration_fee)} for each ${solo ? "player" : "team"}` : "Free entry";
  const cafe = host || readCafeName(vendorId);
  const file = `tournament-${fileSafeName(event.title)}`;
  const text = `${event.title}${cafe ? ` ${host ? "by" : "at"} ${cafe}` : ""}\n${gameLabel(event.game)}, ${when}\n${entry}\nEnter here:`;
  const poster = async () => renderCupPoster({
    sponsors: await loadLogos(event.sponsors || []),
    title: event.title, cafeName: cafe || "Hash for Gamers", game: gameLabel(event.game), when, entry, url, qrUrl,
    prizes: (event.prize_breakdown || []).slice(0, 3).map((p) => `${["1st", "2nd", "3rd"][p.rank - 1] || `${p.rank}th`}: ${prizeText(p)}`),
  });
  const guard = (task: () => Promise<void> | void) => async () => {
    try { await task(); } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); }
  };

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_240px]">
      <div className="space-y-4">
        <div>
          <label htmlFor="cup-url" className="mb-1 block text-xs font-medium text-muted-foreground">Link for players</label>
          <div className="flex flex-wrap gap-2">
            <input id="cup-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="h-[34px] min-w-[220px] flex-1 rounded-lg border border-border bg-card px-3 text-[13px] text-foreground" />
            <Button type="button" variant="outline" onClick={guard(async () => { await navigator.clipboard.writeText(shareUrl); toast.success("Link copied"); })}><Copy />Copy</Button>
            <Button type="button" variant="outline" asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />Open</a></Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" asChild><a href={`https://wa.me/?text=${encodeURIComponent(`${text} ${shareUrl}`)}`} target="_blank" rel="noopener noreferrer"><Share2 />Share on WhatsApp</a></Button>
          <Button type="button" variant="outline" onClick={guard(async () => printCanvas(await poster(), event.title))}><Printer />Print poster</Button>
          <Button type="button" variant="outline" onClick={guard(async () => downloadBlob(canvasToPdfBlob(await poster()), `${file}.pdf`))}><FileText />Poster PDF</Button>
          <Button type="button" variant="outline" onClick={guard(async () => downloadBlob(await canvasToPngBlob(await poster()), `${file}.png`))}><Download />Poster picture</Button>
          <Button type="button" variant="outline" onClick={guard(async () => downloadBlob(await canvasToPngBlob(renderQrCanvas(qrUrl)), `${file}-qr.png`))}><Download />QR only</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {event.visibility === false ? "This tournament is hidden, so players cannot open the link." : `Players open the link, log in and enter. The tournament is also on your ${host ? "page" : "cafe's page"} and on the tournaments page of the Hash website.`}
        </p>
      </div>
      <div className="mx-auto w-full max-w-[240px] rounded-lg bg-white p-3">
        <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={`QR code for ${url}`} className="block h-auto w-full" shapeRendering="crispEdges">
          <path d={qrSvgPath(qr)} fill="#000" />
        </svg>
      </div>
    </div>
  );
}
