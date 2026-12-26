import { fitText, initials, isCafeLogo, loadImage, roundRect } from "@/lib/booking-poster";

/** Ready-to-post pictures for Instagram, drawn in the browser from the cafe's own name, logo and offer. */

export type ArtStyle = "neon" | "arena" | "clean";
export type ArtShape = "post" | "story";
export type ArtText = { headline: string; subline: string; badge: string; footer: string };

export const ART_STYLES: { id: ArtStyle; label: string }[] = [
  { id: "neon", label: "Neon" }, { id: "arena", label: "Arena" }, { id: "clean", label: "Clean" },
];

/** 4:5 is the tallest a feed post can be; 9:16 fills a story. */
export const ART_SIZE: Record<ArtShape, { w: number; h: number }> = { post: { w: 1080, h: 1350 }, story: { w: 1080, h: 1920 } };

const BODY = `-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Segoe UI", Roboto, Arial, sans-serif`;
const HEAD = `"Hash Anton", Impact, "Arial Narrow", ${BODY}`;

const THEMES: Record<ArtStyle, { bg: string; from: string; to: string; text: string; muted: string; badge: string; badgeText: string }> = {
  neon: { bg: "#0b0a1a", from: "#7c3aed", to: "#db2777", text: "#ffffff", muted: "#d4d0ea", badge: "#f0abfc", badgeText: "#2a0a35" },
  arena: { bg: "#07130f", from: "#059669", to: "#0e7490", text: "#ffffff", muted: "#c8e2d8", badge: "#a3e635", badgeText: "#142604" },
  clean: { bg: "#f4f1ea", from: "#ff5a36", to: "#ffb020", text: "#15130f", muted: "#5b554a", badge: "#15130f", badgeText: "#ffffff" },
};

let fontReady: Promise<void> | null = null;
/** The headline font is the poster's own; without it the picture still draws in a system font. */
function loadHeadline() {
  fontReady ??= (async () => {
    try { document.fonts.add(await new FontFace("Hash Anton", "url(/fonts/poster/anton.woff2)").load()); } catch { /* system font */ }
  })();
  return fontReady;
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * scale, ih = img.naturalHeight * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

/** Diagonal light beams behind the headline when the cafe has not added a photo. */
function backdrop(ctx: CanvasRenderingContext2D, t: (typeof THEMES)[ArtStyle], w: number, h: number, light: boolean) {
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, w, h);
  const beam = (x: number, width: number, alpha: number) => {
    const g = ctx.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, t.from);
    g.addColorStop(1, t.to);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + width, 0); ctx.lineTo(x + width - h * 0.42, h); ctx.lineTo(x - h * 0.42, h);
    ctx.closePath();
    ctx.fill();
  };
  beam(w * 0.98, w * 0.5, light ? 1 : 0.9);
  beam(w * 0.86, w * 0.06, light ? 0.55 : 0.45);
  beam(w * 0.74, w * 0.025, light ? 0.35 : 0.3);
  ctx.globalAlpha = 1;
}

export async function renderInstagramArt({ cafeName, logoUrl, photoUrl, text, style, shape }: {
  cafeName: string; logoUrl?: string | null; photoUrl?: string | null; text: ArtText; style: ArtStyle; shape: ArtShape;
}): Promise<HTMLCanvasElement> {
  const t = THEMES[style];
  const { w, h } = ART_SIZE[shape];
  const [logo, photo] = await Promise.all([
    isCafeLogo(logoUrl) ? loadImage(logoUrl, true) : null, photoUrl ? loadImage(photoUrl) : null, loadHeadline(),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const M = 84;
  // Instagram covers the top and bottom of a story with its own buttons.
  const top = shape === "story" ? 270 : M, bottom = shape === "story" ? h - 340 : h - M;
  const onPhoto = !!photo;
  const ink = onPhoto ? "#ffffff" : t.text, soft = onPhoto ? "rgba(255,255,255,0.86)" : t.muted;

  if (photo) {
    cover(ctx, photo, w, h);
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(0,0,0,0.62)"); shade.addColorStop(0.3, "rgba(0,0,0,0.18)");
    shade.addColorStop(0.55, "rgba(0,0,0,0.5)"); shade.addColorStop(1, "rgba(0,0,0,0.92)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  } else backdrop(ctx, t, w, h, style === "clean");

  // Cafe logo and name
  const r = 46, cx = M + r, cy = top + r;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = logo ? "#ffffff" : t.from;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (logo) {
    const scale = Math.min((r * 1.8) / logo.naturalWidth, (r * 1.8) / logo.naturalHeight);
    const lw = logo.naturalWidth * scale, lh = logo.naturalHeight * scale;
    ctx.drawImage(logo, cx - lw / 2, cy - lh / 2, lw, lh);
  } else {
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `800 38px ${BODY}`;
    ctx.fillText(initials(cafeName), cx, cy + 2);
  }
  ctx.restore();
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = ink;
  const nameFit = fitText(ctx, cafeName, w * 0.58, 38, 24, 1, 700, BODY);
  ctx.font = `700 ${nameFit.px}px ${BODY}`;
  ctx.fillText(nameFit.lines[0], cx + r + 24, cy + 1);

  // From the bottom up: how to book, subline, headline, badge
  ctx.textBaseline = "alphabetic";
  let y = bottom;
  const footer = text.footer.trim();
  if (footer) {
    ctx.font = `600 32px ${BODY}`; ctx.fillStyle = soft;
    ctx.fillText(footer, M, y, w - 2 * M);
    y -= 58;
    ctx.fillStyle = ink; ctx.globalAlpha = 0.22; ctx.fillRect(M, y, w - 2 * M, 3); ctx.globalAlpha = 1;
    y -= 44;
  }
  const subline = text.subline.trim();
  if (subline) {
    const fit = fitText(ctx, subline, w - 2 * M, 54, 34, 2, 600, BODY);
    ctx.font = `600 ${fit.px}px ${BODY}`; ctx.fillStyle = soft;
    for (const line of [...fit.lines].reverse()) { ctx.fillText(line, M, y); y -= fit.px * 1.25; }
    y -= 22;
  }
  const headline = (text.headline.trim() || cafeName).toUpperCase();
  const badge = text.badge.trim();
  const room = y - (top + 2 * r + 60) - (badge ? 110 : 0);
  let fit = fitText(ctx, headline, w - 2 * M, 240, 64, 4, 400, HEAD);
  while (fit.px > 64 && fit.lines.length * fit.px * 1.14 > room) fit = fitText(ctx, headline, w - 2 * M, fit.px - 4, 64, 4, 400, HEAD);
  ctx.font = `400 ${fit.px}px ${HEAD}`; ctx.fillStyle = ink;
  for (const line of [...fit.lines].reverse()) { ctx.fillText(line, M, y); y -= fit.px * 1.14; }
  if (badge) {
    y -= 14;
    ctx.font = `700 34px ${BODY}`;
    const bw = Math.min(w - 2 * M, ctx.measureText(badge).width + 56);
    roundRect(ctx, M, y - 48, bw, 70, 14);
    ctx.fillStyle = t.badge; ctx.fill();
    ctx.fillStyle = t.badgeText; ctx.textBaseline = "middle";
    ctx.fillText(badge, M + 28, y - 12, bw - 56);
  }
  return canvas;
}

/** JPEG, because Instagram publishes photos as JPEG only. */
export function artFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => (blob ? resolve(new File([blob], `${name}.jpg`, { type: "image/jpeg" })) : reject(new Error("Could not make the picture"))), "image/jpeg", 0.92));
}
