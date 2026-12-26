import Image from "next/image"
import type { ReactNode } from "react"

const CAFE = {
  label: "Cafe dashboard", title: "Run your gaming cafe from one screen.",
  points: ["Bookings, walk-ins and live sessions", "Consoles, PCs and pricing in one place", "Staff shifts, cash and payments at day end"],
}

/** Split sign-in layout: brand art on the left, the form card on the right (art hides on small screens). */
export function AuthShell({ children, wide = false, about = CAFE }: { children: ReactNode; wide?: boolean; about?: typeof CAFE }) {
  return (
    <div className="hx-auth">
      <div className="hx-auth-art" aria-hidden="true">
        <div className="hx-auth-glow" />
        <div className="hx-auth-copy">
          <span className="hx-eyebrow">Hash for Gamers</span>
          <h2>{about.title}</h2>
          <ul>
            {about.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </div>
      </div>
      <main className="hx-auth-panel">
        <div className={wide ? "hx-auth-card wide" : "hx-auth-card"}>
          <div className="hx-auth-brand">
            <Image src="/hash_for_gamer_logo.webp" alt="" width={40} height={40} priority />
            <div>
              <strong>Hash</strong>
              <span>{about.label}</span>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
