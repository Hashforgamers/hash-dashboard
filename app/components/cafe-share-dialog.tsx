"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Mail, Share2 } from "lucide-react";
import { FaFacebookF, FaInstagram, FaTelegram, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { type CafeFacts, type ShareChannel, shareHref, shareMessage } from "@/lib/cafe-profile";
import {
  QR_SOURCE, type ShareShape, cafeBookingUrl, canvasToPngBlob, downloadBlob, fileSafeName, printableUrl, renderShareCanvas,
} from "@/lib/booking-poster";
import { photo } from "@/lib/photo";

const CHANNELS: { id: ShareChannel; label: string; icon: React.ComponentType<{ className?: string }>; color: string }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: FaWhatsapp, color: "bg-[#25D366] text-black" },
  { id: "facebook", label: "Facebook", icon: FaFacebookF, color: "bg-[#1877F2] text-white" },
  { id: "x", label: "X", icon: FaXTwitter, color: "bg-black text-white ring-1 ring-white/20" },
  { id: "telegram", label: "Telegram", icon: FaTelegram, color: "bg-[#229ED9] text-white" },
  { id: "email", label: "Email", icon: Mail, color: "bg-muted text-foreground ring-1 ring-border" },
];
const TILE = "flex flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-xs text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const ICON = "flex h-11 w-11 items-center justify-center rounded-full";

export function CafeShareDialog({ open, onOpenChange, cafeId, facts, logoUrl, photoUrl }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cafeId: number | string;
  facts: CafeFacts;
  logoUrl?: string | null;
  photoUrl?: string | null;
}) {
  const link = cafeBookingUrl(cafeId, facts.name);
  const linkFor = (source: string) => cafeBookingUrl(cafeId, facts.name, { utm_source: source, utm_medium: "share" });
  const [text, setText] = useState("");
  const [shape, setShape] = useState<ShareShape>("square");
  const [image, setImage] = useState<{ url: string; blob: Blob; shape: ShareShape } | null>(null);
  const [failed, setFailed] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const edited = useRef(false);

  // Prices and stations can arrive after the dialog opens; never overwrite what the owner typed.
  const message = shareMessage(facts);
  useEffect(() => {
    if (!open) edited.current = false;
    if (!edited.current) setText(message);
  }, [open, message]);

  useEffect(() => {
    try {
      setCanShareFiles(!!navigator.canShare?.({ files: [new File([""], "cafe.png", { type: "image/png" })] }));
    } catch { /* no file sharing in this browser */ }
  }, []);

  const lines = [facts.stations, facts.price, facts.hours].filter(Boolean).join("\n");
  useEffect(() => {
    if (!open) return;
    let cancelled = false, url = "";
    setImage(null);
    setFailed(false);
    renderShareCanvas({
      cafeName: facts.name, logoUrl, photoUrl: photo(photoUrl, 1080), facts: lines.split("\n"),
      qrUrl: cafeBookingUrl(cafeId, facts.name, QR_SOURCE), displayUrl: printableUrl(link),
    }, shape)
      .then(canvasToPngBlob)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ url, blob, shape });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [open, shape, cafeId, facts.name, lines, link, logoUrl, photoUrl]);

  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(done);
    } catch {
      toast.error("Could not copy. Select the text and copy it yourself.");
    }
  };
  const fileName = `${fileSafeName(facts.name)}-${shape}.png`;
  const download = () => { if (image) downloadBlob(image.blob, fileName); };

  // Instagram has no "share this link" page: on a phone the picture goes through the share sheet,
  // on a computer the owner gets the picture and the link to post themselves.
  const sharePicture = async (source: string) => {
    if (!image) return;
    const url = linkFor(source);
    if (canShareFiles) {
      try {
        await navigator.share({ files: [new File([image.blob], fileName, { type: "image/png" })], text: `${text}\n\nBook here: ${url}` });
      } catch (error) {
        if ((error as DOMException)?.name !== "AbortError") toast.error("Could not open sharing. Download the picture instead.");
      }
      return;
    }
    download();
    await copy(url, "Picture downloaded and link copied. Post the picture on Instagram and add the link.");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Share your café</DialogTitle>
          <DialogDescription>Customers who open the link can book a slot straight away.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-5 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="order-last space-y-3 md:order-none">
            <div className="flex h-[260px] items-center justify-center overflow-hidden rounded-lg border bg-muted/40 md:h-[320px]">
              {image ? <img src={image.url} alt={`Picture of ${facts.name} with its booking QR code`} className="max-h-full max-w-full object-contain" />
                : failed ? <p className="px-4 text-center text-xs text-muted-foreground">Could not make the picture. The link and message still work.</p>
                : <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Making the picture" />}
            </div>
            <div role="radiogroup" aria-label="Picture shape" className="grid grid-cols-2 rounded-md border p-0.5 text-xs">
              {([["square", "Post"], ["story", "Story / Status"]] as [ShareShape, string][]).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={shape === value} onClick={() => setShape(value)}
                  className={`rounded px-2 py-1.5 ${shape === value ? "bg-foreground text-background" : "text-muted-foreground"}`}>{label}</button>
              ))}
            </div>
            <Button type="button" variant="outline" className="w-full" onClick={download} disabled={!image}><Download className="mr-2 h-4 w-4" />Download picture</Button>
          </div>

          <div className="min-w-0 space-y-4">
            <div>
              <label htmlFor="cafe-share-text" className="mb-1 block text-xs font-medium text-muted-foreground">Message (you can change it)</label>
              <Textarea id="cafe-share-text" rows={7} value={text} onChange={(e) => { edited.current = true; setText(e.target.value); }} className="resize-none text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
              {CHANNELS.map(({ id, label, icon: Icon, color }) => (
                <a key={id} href={shareHref(id, { name: facts.name, text, url: linkFor(id) })} target="_blank" rel="noopener noreferrer" className={TILE} aria-label={`Share on ${label}`}>
                  <span className={`${ICON} ${color}`}><Icon className="h-5 w-5" /></span>{label}
                </a>
              ))}
              <button type="button" onClick={() => sharePicture("instagram")} disabled={!image} className={TILE} aria-label="Share on Instagram">
                <span className={`${ICON} bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white`}><FaInstagram className="h-5 w-5" /></span>Instagram
              </button>
            </div>
            <div>
              <label htmlFor="cafe-share-link" className="mb-1 block text-xs font-medium text-muted-foreground">Booking link</label>
              <div className="flex gap-2">
                <input id="cafe-share-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-md border bg-transparent px-3 text-xs" />
                <Button type="button" variant="outline" className="h-9" onClick={() => copy(linkFor("copied_link"), "Booking link copied")}><Copy className="mr-2 h-4 w-4" />Copy</Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => copy(`${text}\n\nBook here: ${linkFor("copied_link")}`, "Message copied")}><Copy className="mr-2 h-4 w-4" />Copy message</Button>
              {canShareFiles && <Button type="button" variant="outline" onClick={() => sharePicture("share_sheet")} disabled={!image}><Share2 className="mr-2 h-4 w-4" />Picture to any app</Button>}
            </div>
            <p className="text-xs text-muted-foreground">
              WhatsApp, Telegram and Email open with the message ready. Facebook shows only your page preview. {canShareFiles ? "Instagram opens your device's share menu with the picture." : "For Instagram, the picture downloads and the link is copied for you to post."}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
