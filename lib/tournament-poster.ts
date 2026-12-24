import { drawQr, encodeQr } from "@/lib/qr-code";
import { printableUrl } from "@/lib/booking-poster";

const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Segoe UI", Roboto, Arial, sans-serif`;

export interface CupPoster {
  title: string;
  cafeName: string;
  game: string;
  when: string;
  entry: string;
  /** "1st: ₹2,000", at most three. */
  prizes: string[];
  url: string;
  qrUrl: string;
  /** The presenting brand first. `logo` is null when there is none or it did not load. */
  sponsors: { name: string; presenter: boolean; logo: HTMLImageElement | null }[];
}

/** The logos, ready to draw. A logo that does not load leaves the brand's name on the poster. */
export function loadLogos(sponsors: { name: string; presenter: boolean; logo_url: string }[]): Promise<CupPoster["sponsors"]> {
  return Promise.all(sponsors.map(({ name, presenter, logo_url }) => new Promise<CupPoster["sponsors"][number]>((done) => {
    if (!logo_url) return done({ name, presenter, logo: null });
    const image = new Image();
    const timer = setTimeout(() => done({ name, presenter, logo: null }), 6000);
    const end = (logo: HTMLImageElement | null) => { clearTimeout(timer); done({ name, presenter, logo }); };
    image.crossOrigin = "anonymous"; // or the canvas could not be saved
    image.onload = () => end(image.width ? image : null);
    image.onerror = () => end(null);
    image.src = logo_url;
  })));
}

/** An A4 portrait poster (150 dpi) for one tournament, dark text on white so any office printer handles it. */
export function renderCupPoster(p: CupPoster): HTMLCanvasElement {
  const W = 1240, H = 1754, M = 90;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#2f5bea";
  ctx.fillRect(0, 0, W, 18);
  ctx.textAlign = "center";

  // Wraps to at most two lines, shrinking until the text fits.
  const text = (value: string, y: number, px: number, weight: number, color: string, lines = 1) => {
    ctx.fillStyle = color;
    for (let size = px; ; size -= 4) {
      ctx.font = `${weight} ${size}px ${FONT}`;
      const rows: string[] = [];
      for (const word of value.split(/\s+/)) {
        const next = rows.length ? `${rows[rows.length - 1]} ${word}` : word;
        if (rows.length && ctx.measureText(next).width <= W - 2 * M) rows[rows.length - 1] = next;
        else rows.push(word);
      }
      const fits = rows.length <= lines && rows.every((r) => ctx.measureText(r).width <= W - 2 * M);
      if (!fits && size > 22) continue;
      rows.slice(0, lines).forEach((row, i) => ctx.fillText(row, W / 2, y + i * size * 1.12, W - 2 * M));
      return y + Math.min(rows.length, lines) * size * 1.12;
    }
  };

  let y = text(p.cafeName, 120, 40, 600, "#5c6270");
  y = text(p.title, y + 60, 104, 800, "#0b0d12", 2);
  const presenter = p.sponsors.find((s) => s.presenter);
  if (presenter) y = text(`Presented by ${presenter.name}`, y - 34, 38, 600, "#5c6270") + 40;
  y = text(p.game, y + 6, 46, 700, "#2f5bea");
  y = text(p.when, y + 40, 50, 700, "#0b0d12");
  y = text(p.entry, y + 10, 40, 500, "#0b0d12");
  if (p.prizes.length) {
    y = text("PRIZES", y + 34, 28, 700, "#5c6270") + 16;
    for (const prize of p.prizes) y = text(prize, y + 14, 44, 700, "#0b0d12");
  }
  // One row of brands above the footer: a logo when there is one, else the name.
  const row = p.sponsors.length ? 150 : 0;
  if (row) {
    const cell = Math.min(300, (W - 2 * M) / p.sponsors.length), left = W / 2 - (cell * p.sponsors.length) / 2, top = H - 170 - row;
    p.sponsors.forEach(({ name, logo }, i) => {
      const center = left + cell * (i + 0.5), wide = cell - 30, high = 90;
      if (logo) {
        const scale = Math.min(wide / logo.width, high / logo.height);
        ctx.drawImage(logo, center - (logo.width * scale) / 2, top + (high - logo.height * scale) / 2, logo.width * scale, logo.height * scale);
      } else {
        ctx.fillStyle = "#0b0d12";
        ctx.font = `700 30px ${FONT}`;
        ctx.fillText(name, center, top + high / 2 + 10, wide);
      }
    });
  }
  const qr = Math.min(620, H - y - 250 - row);
  drawQr(ctx, encodeQr(p.qrUrl, "Q"), (W - qr) / 2, y + 10, qr);
  text("Scan to enter your team", y + qr + 50, 42, 700, "#0b0d12");
  text(printableUrl(p.url), H - 110, 28, 500, "#5c6270");
  text("Powered by Hash for Gamers", H - 60, 24, 500, "#5c6270");
  return canvas;
}
