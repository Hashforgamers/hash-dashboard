import { drawQr, encodeQr } from "@/lib/qr-code";

/** Public website that hosts each cafe's booking page. */
export const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || "https://www.hashforgamers.com").replace(/\/+$/, "");

/** Same rules as the website's slugify (hfg-new-landing-page src/lib/verticals.js). */
export function slugify(text: string): string {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

/**
 * The per-cafe booking URL: /book/<cafe-name>-<vendor_id>. The website looks the cafe up by the
 * trailing id and permanently redirects any other spelling to its canonical URL (keeping utm_*),
 * so printed links and QRs keep working after the cafe is renamed.
 */
export function cafeBookingUrl(vendorId: number | string, cafeName?: string, source?: { utm_source: string; utm_medium: string }): string {
  const slug = slugify(cafeName || "");
  const url = `${WEBSITE_URL}/book/${slug ? `${slug}-` : ""}${encodeURIComponent(String(vendorId))}`;
  if (!source) return url;
  return `${url}?${new URLSearchParams(source).toString()}`;
}

/** The link as printed: no scheme, no "www.". */
export function printableUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\?.*$/, "");
}

export const QR_SOURCE = { utm_source: "dashboard_qr", utm_medium: "qr" };
export const SHARE_SOURCE = { utm_source: "dashboard_link", utm_medium: "share" };

// Same font stack as the dashboard (app/globals.css).
const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, "Segoe UI", Roboto, Arial, sans-serif`;

export function loadImage(src: string, crossOrigin = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Cafe logos live on another host (Cloudinary). Loading them with CORS keeps the canvas exportable;
    // a host without CORS headers fails here and the poster falls back to the cafe's initials.
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Splits text into at most maxLines lines that fit width, shrinking the font until they do. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startPx: number, minPx: number, maxLines: number, weight = 800, family = FONT) {
  for (let px = startPx; px >= minPx; px -= 4) {
    ctx.font = `${weight} ${px}px ${family}`;
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth || !line) line = next;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) return { px, lines };
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) clipped = clipped.slice(0, -1);
  return { px: minPx, lines: [clipped === text ? text : `${clipped}…`] };
}

/**
 * Fits a booking URL on one line. Long cafe names drop slug words from the end but keep the
 * trailing "-<id>", so the shortened link still opens the right cafe.
 */
function fitUrl(ctx: CanvasRenderingContext2D, url: string, maxWidth: number, startPx: number, minPx: number) {
  const m = /^(.*\/book\/)(.*?)(-?\d+)$/.exec(url);
  let words = m ? m[2].split("-").filter(Boolean) : [];
  for (;;) {
    const text = m ? `${m[1]}${words.join("-")}${words.length ? m[3] : m[3].replace(/^-/, "")}` : url;
    for (let px = startPx; px >= minPx; px -= 2) {
      ctx.font = `700 ${px}px ${FONT}`;
      if (ctx.measureText(text).width <= maxWidth) return { px, lines: [text] };
    }
    if (!m || !words.length) return fitText(ctx, text, maxWidth, minPx, minPx, 1, 700);
    words = words.slice(0, -1);
    while (words.length && /^(and|the|of|at|in|by|n)$/.test(words[words.length - 1])) words = words.slice(0, -1);
  }
}

/** A plain QR image (with quiet zone) for sharing or using in the cafe's own designs. */
export function renderQrCanvas(url: string, sizePx = 1024): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext("2d")!;
  drawQr(ctx, encodeQr(url, "Q"), 0, 0, sizePx);
  return canvas;
}

export type PosterStyle = "gaming" | "ink-saver";

interface PosterInput {
  cafeName: string;
  qrUrl: string;
  displayUrl: string;
  /** The cafe's profile logo from Settings > Cafe Profile (cafeProfile.profileImage). */
  logoUrl?: string | null;
}

/** An A4 portrait poster (150 dpi) with the cafe's logo and name, the booking QR and Hash branding. */
export async function renderPosterCanvas(input: PosterInput, style: PosterStyle = "gaming"): Promise<HTMLCanvasElement> {
  return renderPoster(input, style === "ink-saver" ? INK_SAVER : DARK);
}

/** Hash's placeholder logo is what Settings shows when a cafe has not uploaded one. */
export function isCafeLogo(url?: string | null): url is string {
  return !!url && /^(https?:|data:|blob:|\/)/.test(url) && !/hash_for_gamer_logo/i.test(url);
}

interface PosterTheme {
  dark: boolean;
  bg: string;
  card: string | null;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  badgeFill: string | null;
  chipText: string;
  chipFill: string | null;
  chipBorder: string;
  chipDot: string;
  hashLogo: string;
}

// Colours from the dashboard's dark theme (app/globals.css): app base, card surface, Hash blue, muted text.
const DARK: PosterTheme = {
  dark: true,
  bg: "#0b0d12",
  card: "#12151c",
  border: "rgba(255,255,255,0.08)",
  text: "#f2f4f8",
  muted: "#959aa8",
  accent: "#4f7cf8",
  accentSoft: "#8aa6ff",
  badgeFill: "rgba(79,124,248,0.14)",
  chipText: "#6ee7b7",
  chipFill: "rgba(16,185,129,0.14)",
  chipBorder: "rgba(52,211,153,0.40)",
  chipDot: "#34d399",
  hashLogo: "/poster/hash-logo.png",
};

// Same layout on white with outlines only, so office printers spend ink on the QR and text.
const INK_SAVER: PosterTheme = {
  dark: false,
  bg: "#ffffff",
  card: null,
  border: "#d5d9e0",
  text: "#0b0d12",
  muted: "#5c6270",
  accent: "#2f5bea",
  accentSoft: "#2f5bea",
  badgeFill: null,
  chipText: "#047857",
  chipFill: null,
  chipBorder: "#9fd8c0",
  chipDot: "#10b981",
  hashLogo: "/blackhashlogo2.png",
};

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

function spacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacingPx: number, align: "left" | "center" | "right" = "left") {
  const chars = Array.from(text);
  const width = chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + spacingPx * (chars.length - 1);
  let cx = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  const prev = ctx.textAlign;
  ctx.textAlign = "left";
  chars.forEach((c) => { ctx.fillText(c, cx, y); cx += ctx.measureText(c).width + spacingPx; });
  ctx.textAlign = prev;
  return width;
}

export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const pick = words.length > 1 ? [words[0], words[1]] : words;
  return pick.map((w) => Array.from(w)[0]).join("").toUpperCase().slice(0, 2) || "#";
}

/**
 * The colour to put behind a logo. A logo with its own solid background continues that colour. A see-through
 * logo gets white or the dashboard's dark base, whichever hides less of it: white and silver logos vanish on
 * white, black ones on dark. `data` is RGBA pixels, `size` the width and height of that square sample.
 */
export function logoBackdrop(data: ArrayLike<number>, size: number): string {
  const at = (x: number, y: number) => (y * size + x) * 4;
  const last = size - 1;
  const corners = [at(0, 0), at(last, 0), at(0, last), at(last, last)];
  if (corners.every((i) => data[i + 3] > 250)) {
    const [r, g, b] = [0, 1, 2].map((c) => corners.map((i) => data[i + c]));
    const same = [r, g, b].every((v) => Math.max(...v) - Math.min(...v) < 24);
    return same ? `rgb(${[r, g, b].map((v) => Math.round(v.reduce((a, n) => a + n, 0) / 4)).join(", ")})` : "#ffffff";
  }
  const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  let lostOnWhite = 0, lostOnDark = 0;
  for (let i = 0; i < size * size * 4; i += 4) {
    const alpha = data[i + 3] / 255;
    if (alpha < 0.2) continue;
    const lum = 0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]);
    // Below 2:1 contrast a shape is hard to make out. 0.004 is the luminance of the dark base.
    if (1.05 / (lum + 0.05) < 2) lostOnWhite += alpha;
    if ((lum + 0.05) / (0.004 + 0.05) < 2) lostOnDark += alpha;
  }
  return lostOnWhite > lostOnDark ? DARK.bg : "#ffffff";
}

/** Fills the current clip with the logo's backdrop and draws the logo centred in a box of the given size. */
export function drawLogoOnBackdrop(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, cx: number, cy: number, r: number, box: number) {
  let backdrop = "#ffffff";
  try {
    const sample = document.createElement("canvas");
    sample.width = sample.height = 64;
    const sctx = sample.getContext("2d")!;
    sctx.drawImage(logo, 0, 0, 64, 64);
    backdrop = logoBackdrop(sctx.getImageData(0, 0, 64, 64).data, 64);
  } catch { /* pixels not readable: keep white */ }
  ctx.fillStyle = backdrop;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = Math.min(box / logo.naturalWidth, box / logo.naturalHeight);
  const w = logo.naturalWidth * scale, h = logo.naturalHeight * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
}

/** The cafe logo in a round frame, like the Cafe Profile avatar in Settings; initials when there is none. */
function drawCafeLogo(ctx: CanvasRenderingContext2D, t: PosterTheme, logo: HTMLImageElement | null, name: string, cx: number, cy: number, r: number) {
  // Ring
  ctx.save();
  if (t.dark) {
    ctx.shadowColor = "rgba(79,124,248,0.55)";
    ctx.shadowBlur = 60;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  if (t.dark) {
    const ring = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    ring.addColorStop(0, "#4f7cf8");
    ring.addColorStop(1, "#8b5cf6");
    ctx.fillStyle = ring;
    ctx.fill();
  } else {
    ctx.lineWidth = 4;
    ctx.strokeStyle = t.border;
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (logo) {
    drawLogoOnBackdrop(ctx, logo, cx, cy, r, r * 2 * 0.86);
  } else {
    if (t.dark) {
      const fill = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      fill.addColorStop(0, "#1b2340");
      fill.addColorStop(1, "#141a2e");
      ctx.fillStyle = fill;
    } else {
      ctx.fillStyle = "#ffffff";
    }
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = t.accentSoft;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${Math.round(r * 0.8)}px ${FONT}`;
    ctx.fillText(initials(name), cx, cy + r * 0.04);
  }
  ctx.restore();
}

function chip(ctx: CanvasRenderingContext2D, t: PosterTheme, text: string, right: number, cy: number) {
  ctx.font = `600 24px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const h = 52, w = tw + 72, x = right - w, y = cy - h / 2;
  roundRect(ctx, x, y, w, h, h / 2);
  if (t.chipFill) { ctx.fillStyle = t.chipFill; ctx.fill(); }
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.chipBorder;
  ctx.stroke();
  ctx.fillStyle = t.chipDot;
  ctx.beginPath();
  ctx.arc(x + 30, cy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = t.chipText;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 50, cy + 1);
}

async function renderPoster({ cafeName, qrUrl, displayUrl, logoUrl }: PosterInput, t: PosterTheme): Promise<HTMLCanvasElement> {
  const W = 1240, H = 1754, M = 80;
  const name = cafeName.trim() || "Our Café";
  const [hashLogo, cafeLogo] = await Promise.all([
    loadImage(t.hashLogo),
    isCafeLogo(logoUrl) ? loadImage(logoUrl, true) : Promise.resolve(null),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Background
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  if (t.dark) {
    glow(ctx, W - 120, 120, 820, "#4f7cf8", 0.30);
    glow(ctx, 80, H - 200, 760, "#8b5cf6", 0.16);
    ctx.strokeStyle = "rgba(255,255,255,0.025)";
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= W; gx += 62) { ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, H); ctx.stroke(); }
    for (let gy = 0; gy <= H; gy += 62) { ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke(); }
  } else {
    ctx.lineWidth = 3;
    ctx.strokeStyle = t.border;
    roundRect(ctx, 36, 36, W - 72, H - 72, 40);
    ctx.stroke();
  }

  // Header: Hash mark like the dashboard sidebar, and a status chip like the top bar.
  const headY = 112;
  if (hashLogo) ctx.drawImage(hashLogo, M, headY - 44, 88, 88);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.text;
  ctx.font = `700 32px ${FONT}`;
  ctx.fillText("Hash", M + 106, headY - 4);
  ctx.fillStyle = t.muted;
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText("for Gamers", M + 106, headY + 28);
  chip(ctx, t, "Online booking open", W - M, headY);
  ctx.fillStyle = t.border;
  ctx.fillRect(M, 196, W - 2 * M, 2);

  // Cafe identity
  const logoR = 124;
  const logoCy = 250 + logoR;
  drawCafeLogo(ctx, t, cafeLogo, name, W / 2, logoCy, logoR);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.text;
  const title = fitText(ctx, name, W - 2 * M - 40, 88, 50, 2, 800);
  ctx.font = `800 ${title.px}px ${FONT}`;
  let y = logoCy + logoR + 44 + title.px * 0.82;
  title.lines.forEach((line, i) => { ctx.fillText(line, W / 2, y); if (i < title.lines.length - 1) y += title.px * 1.12; });
  y += 58;
  ctx.fillStyle = t.muted;
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText("Book your gaming slot online", W / 2, y);

  // Main card: headline and steps on the left, the QR on a white tile on the right.
  const footerH = 150, linkH = 170;
  const cardX = M, cardW = W - 2 * M, pad = 48;
  const cardY = Math.max(y + 60, 760);
  const tile = Math.max(470, Math.min(556, H - footerH - linkH - cardY - pad * 2));
  const cardH = tile + pad * 2;
  roundRect(ctx, cardX, cardY, cardW, cardH, 36);
  if (t.card) { ctx.fillStyle = t.card; ctx.fill(); }
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.border;
  ctx.stroke();

  const tileX = cardX + cardW - pad - tile, tileY = cardY + pad;
  ctx.save();
  if (t.dark) {
    ctx.shadowColor = "rgba(79,124,248,0.6)";
    ctx.shadowBlur = 50;
    ctx.fillStyle = "#4f7cf8";
    roundRect(ctx, tileX - 5, tileY - 5, tile + 10, tile + 10, 34);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, tileX, tileY, tile, tile, 30);
  ctx.fill();
  if (!t.dark) { ctx.lineWidth = 3; ctx.strokeStyle = t.border; ctx.stroke(); }
  const qrPad = Math.round(tile * 0.06);
  drawQr(ctx, encodeQr(qrUrl, "Q"), tileX + qrPad, tileY + qrPad, tile - qrPad * 2, 0);

  const leftX = cardX + pad, leftW = tileX - 28 - leftX;
  const scale = tile / 556;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const hPx = Math.round(70 * scale);
  ctx.font = `800 ${hPx}px ${FONT}`;
  let ly = tileY + hPx * 0.86;
  ctx.fillStyle = t.text;
  ctx.fillText("Scan.", leftX, ly); ly += hPx * 1.08;
  ctx.fillText("Book.", leftX, ly); ly += hPx * 1.08;
  const go = "Game on.";
  const gw = ctx.measureText(go).width;
  if (t.dark) {
    const g = ctx.createLinearGradient(leftX, 0, leftX + gw, 0);
    g.addColorStop(0, "#6f95ff");
    g.addColorStop(1, "#a78bfa");
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = t.accent;
  }
  ctx.fillText(go, leftX, ly);

  const steps: [string, string][] = [
    ["Scan the code", "Phone camera or Google Lens"],
    ["Log in", "With Google or Apple"],
    ["Pick your slot", "Pay online or at the café"],
  ];
  const stepsTop = ly + 46 * scale;
  const stepGap = (tileY + tile - stepsTop) / steps.length;
  const badgeR = 25;
  const textX = leftX + badgeR * 2 + 20;
  // One size for every step's subtitle, the largest that fits them all.
  const subPx = Math.min(...steps.map(([, sub]) => fitText(ctx, sub, leftW - (textX - leftX), 22, 17, 1, 500).px));
  steps.forEach(([head, sub], i) => {
    const sy = stepsTop + i * stepGap + stepGap / 2;
    ctx.beginPath();
    ctx.arc(leftX + badgeR, sy - 2, badgeR, 0, Math.PI * 2);
    if (t.badgeFill) { ctx.fillStyle = t.badgeFill; ctx.fill(); }
    ctx.lineWidth = 2;
    ctx.strokeStyle = t.dark ? "rgba(79,124,248,0.6)" : t.accent;
    ctx.stroke();
    ctx.fillStyle = t.accentSoft;
    ctx.font = `700 24px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), leftX + badgeR, sy - 1);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const tx = textX;
    ctx.fillStyle = t.text;
    ctx.font = `700 ${Math.round(30 * Math.max(scale, 0.9))}px ${FONT}`;
    ctx.fillText(head, tx, sy - 6);
    ctx.fillStyle = t.muted;
    ctx.font = `500 ${subPx}px ${FONT}`;
    ctx.fillText(sub, tx, sy + 26);
  });

  // Booking link, styled like the dashboard's link field (no white banner).
  let fy = cardY + cardH + 58;
  ctx.fillStyle = t.muted;
  ctx.font = `600 20px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  spacedText(ctx, "OR OPEN THIS LINK", M + 4, fy, 3);
  fy += 20;
  const fieldH = 86;
  roundRect(ctx, M, fy, W - 2 * M, fieldH, 20);
  if (t.card) { ctx.fillStyle = t.card; ctx.fill(); }
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.dark ? "rgba(255,255,255,0.12)" : t.border;
  ctx.stroke();
  // Globe icon
  const ix = M + 50, iy = fy + fieldH / 2;
  ctx.strokeStyle = t.accentSoft;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ix, iy, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(ix, iy, 7, 16, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ix - 16, iy); ctx.lineTo(ix + 16, iy); ctx.stroke();
  const link = fitUrl(ctx, displayUrl, W - 2 * M - 120, 34, 22);
  ctx.font = `700 ${link.px}px ${FONT}`;
  ctx.fillStyle = t.text;
  ctx.textBaseline = "middle";
  ctx.fillText(link.lines[0], M + 88, iy + 1);

  // Footer
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.muted;
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText("Powered by Hash for Gamers  ·  hashforgamers.com", W / 2, H - 76);
  if (t.dark) {
    const bar = ctx.createLinearGradient(0, 0, W, 0);
    bar.addColorStop(0, "#4f7cf8");
    bar.addColorStop(1, "#8b5cf6");
    ctx.fillStyle = bar;
    ctx.fillRect(0, H - 10, W, 10);
  }
  return canvas;
}

export type ShareShape = "square" | "story";

export interface ShareImageInput extends PosterInput {
  /** First gallery photo, used behind the cafe's name. */
  photoUrl?: string | null;
  /** Short facts such as hours, stations and price; empty ones are left out. */
  facts: string[];
}

/** A picture for chats and posts (1080x1080) or for WhatsApp Status and Instagram Stories (1080x1920). */
export async function renderShareCanvas({ cafeName, qrUrl, displayUrl, logoUrl, photoUrl, facts }: ShareImageInput, shape: ShareShape): Promise<HTMLCanvasElement> {
  const t = DARK;
  const story = shape === "story";
  const W = 1080, H = story ? 1920 : 1080, M = 72;
  const name = cafeName.trim() || "Our Café";
  const [hashLogo, cafeLogo, cafePhoto] = await Promise.all([
    loadImage(t.hashLogo),
    isCafeLogo(logoUrl) ? loadImage(logoUrl, true) : Promise.resolve(null),
    photoUrl ? loadImage(photoUrl, true) : Promise.resolve(null),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  // The cafe's own photo fades into the background; without one, the poster's glow.
  const photoH = story ? 900 : 560;
  if (cafePhoto) {
    const scale = Math.max(W / cafePhoto.naturalWidth, photoH / cafePhoto.naturalHeight);
    const w = cafePhoto.naturalWidth * scale, h = cafePhoto.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, photoH);
    ctx.clip();
    ctx.drawImage(cafePhoto, (W - w) / 2, (photoH - h) / 2, w, h);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, 0, 0, photoH);
    fade.addColorStop(0, "rgba(11,13,18,0.62)");
    fade.addColorStop(0.45, "rgba(11,13,18,0.55)");
    fade.addColorStop(1, "rgba(11,13,18,1)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, photoH + 1);
  } else {
    glow(ctx, W - 80, 100, 760, "#4f7cf8", 0.3);
    glow(ctx, 60, H - 160, 700, "#8b5cf6", 0.16);
  }

  // Instagram and WhatsApp cover the top and bottom of a story with their own buttons.
  const top = story ? 250 : 64;
  if (hashLogo) ctx.drawImage(hashLogo, M, top, 64, 64);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = t.text;
  ctx.font = `600 28px ${FONT}`;
  ctx.fillText("Hash for Gamers", M + 80, top + 33);
  chip(ctx, t, "Book online", W - M, top + 32);

  const lines = facts.map((f) => f.trim()).filter(Boolean).slice(0, 4);
  ctx.textBaseline = "alphabetic";
  if (story) {
    const r = 120, cy = 530;
    drawCafeLogo(ctx, t, cafeLogo, name, W / 2, cy, r);
    ctx.textAlign = "center";
    ctx.fillStyle = t.text;
    const title = fitText(ctx, name, W - 2 * M, 92, 52, 2);
    let y = cy + r + 50 + title.px * 0.82;
    title.lines.forEach((line) => { ctx.fillText(line, W / 2, y); y += title.px * 1.1; });
    y += 6;
    ctx.fillStyle = "#c3c8d4";
    lines.forEach((line) => {
      const fit = fitText(ctx, line, W - 2 * M, 36, 26, 1, 500);
      ctx.fillText(fit.lines[0], W / 2, y);
      y += 54;
    });
    const tile = 440, tileY = Math.max(y + 6, 1050);
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, (W - tile) / 2, tileY, tile, tile, 32);
    ctx.fill();
    drawQr(ctx, encodeQr(qrUrl, "Q"), (W - tile) / 2 + 28, tileY + 28, tile - 56, 0);
    ctx.fillStyle = t.text;
    ctx.font = `700 40px ${FONT}`;
    ctx.fillText("Scan to book your slot", W / 2, tileY + tile + 68);
    ctx.fillStyle = t.accentSoft;
    const url = fitUrl(ctx, displayUrl, W - 2 * M, 32, 24);
    ctx.fillText(url.lines[0], W / 2, tileY + tile + 118);
    return canvas;
  }

  const r = 84, cy = 290;
  drawCafeLogo(ctx, t, cafeLogo, name, M + r + 10, cy, r);
  ctx.textAlign = "left";
  ctx.fillStyle = t.text;
  const nameX = M + r * 2 + 56;
  const title = fitText(ctx, name, W - M - nameX, 80, 44, 2);
  let ty = cy - ((title.lines.length - 1) * title.px * 1.1) / 2 + title.px * 0.35;
  title.lines.forEach((line) => { ctx.fillText(line, nameX, ty); ty += title.px * 1.1; });

  const tile = 380, tileX = W - M - tile, tileY = 480;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, tileX, tileY, tile, tile, 28);
  ctx.fill();
  drawQr(ctx, encodeQr(qrUrl, "Q"), tileX + 24, tileY + 24, tile - 48, 0);

  const textW = tileX - 48 - M;
  ctx.fillStyle = t.text;
  ctx.font = `800 52px ${FONT}`;
  ctx.fillText("Scan to book", M, tileY + 46);
  ctx.fillText("your slot", M, tileY + 104);
  let y = tileY + 176;
  ctx.fillStyle = "#c3c8d4";
  for (const line of lines) {
    const fit = fitText(ctx, line, textW, 32, 28, 2, 500);
    if (y + (fit.lines.length - 1) * 40 > tileY + tile + 6) break;
    fit.lines.forEach((l) => { ctx.fillText(l, M, y); y += 40; });
    y += 14;
  }
  ctx.fillStyle = t.border;
  ctx.fillRect(M, 930, W - 2 * M, 2);
  ctx.fillStyle = t.accentSoft;
  const url = fitUrl(ctx, displayUrl, W - 2 * M, 36, 24);
  ctx.fillText(url.lines[0], M, 990);
  return canvas;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Wraps a canvas as a one-page A4 PDF (JPEG image), without a PDF library. */
export function canvasToPdfBlob(canvas: HTMLCanvasElement): Blob {
  const jpeg = base64ToBytes(canvas.toDataURL("image/jpeg", 0.95).split(",")[1]);
  const pageW = 595.28, pageH = 841.89;
  const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (body: () => void) => { offsets.push(length); body(); };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(() => push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"));
  obj(() => push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"));
  obj(() => push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`));
  obj(() => {
    push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    push(jpeg);
    push("\nendstream\nendobj\n");
  });
  obj(() => push(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`));
  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let offset = 0;
  parts.forEach((part) => { out.set(part, offset); offset += part.length; });
  return new Blob([out], { type: "application/pdf" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create the image"))), "image/png"));
}

/** Prints the poster from a hidden iframe so no popup is needed. */
export function printCanvas(canvas: HTMLCanvasElement, title: string) {
  const dataUrl = canvas.toDataURL("image/png");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentWindow!.document;
  doc.open();
  doc.write(`<!doctype html><html><head><title>${title.replace(/[<>&"]/g, "")}</title><style>@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0}img{display:block;width:210mm;height:297mm;object-fit:contain}</style></head><body><img alt="" src="${dataUrl}"></body></html>`);
  doc.close();
  const img = doc.querySelector("img")!;
  const go = () => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    window.setTimeout(() => frame.remove(), 60000);
  };
  if (img.complete) go(); else img.onload = go;
}

export function fileSafeName(name: string): string {
  return (name || "cafe").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "cafe";
}
