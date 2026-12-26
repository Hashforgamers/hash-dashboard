import { cafeBookingUrl, slugify, WEBSITE_URL } from "@/lib/booking-poster";

/**
 * The cafe's own Instagram link: <dashboard>/ig/<cafe-name>-<id>. It counts the visitor for the
 * Instagram page and sends them on to the cafe's booking page on the website.
 */
export type IgLinkSource = "bio" | "story" | "post" | "dm";
const SOURCES: IgLinkSource[] = ["bio", "story", "post", "dm"];

export function instagramLink(origin: string, vendorId: number | string, cafeName?: string, source: IgLinkSource = "bio"): string {
  const slug = slugify(cafeName || "");
  return `${origin.replace(/\/+$/, "")}/ig/${slug ? `${slug}-` : ""}${encodeURIComponent(String(vendorId))}${source === "bio" ? "" : `?from=${source}`}`;
}

/** Where a tapped link goes. One that names no cafe opens the list of cafes and counts for nobody. */
export function instagramLinkTarget(cafe: string, from?: string | null): { vendorId: number | null; source: IgLinkSource; url: string } {
  const match = /^(?:(.*)-)?(\d{1,9})$/.exec(cafe);
  const source = SOURCES.includes(from as IgLinkSource) ? (from as IgLinkSource) : "bio";
  if (!match) return { vendorId: null, source, url: `${WEBSITE_URL}/book` };
  const vendorId = Number(match[2]);
  return { vendorId, source, url: cafeBookingUrl(vendorId, match[1], { utm_source: "instagram", utm_medium: source }) };
}

/** Apps and search engines open links to draw a preview. Those are not customers. */
export const isLinkPreview = (userAgent: string) =>
  !userAgent || /bot\b|crawl|spider|preview|externalhit|externalagent|facebookcatalog|whatsapp|slurp|curl|wget|python|headless/i.test(userAgent);
