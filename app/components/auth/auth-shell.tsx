import Image from "next/image"
import type { ReactNode } from "react"

/** Split sign-in layout: brand art on the left, the form card on the right (art hides on small screens). */
export function AuthShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="hx-auth">
      <div className="hx-auth-art" aria-hidden="true">
        <div className="hx-auth-glow" />
        <div className="hx-auth-copy">
          <span className="hx-eyebrow">Hash for Gamers</span>
          <h2>Run your gaming cafe from one screen.</h2>
          <ul>
            <li>Bookings, walk-ins and live sessions</li>
            <li>Consoles, PCs and pricing in one place</li>
            <li>Staff shifts, cash and payments at day end</li>
          </ul>
        </div>
      </div>
      <main className="hx-auth-panel">
        <div className={wide ? "hx-auth-card wide" : "hx-auth-card"}>
          <div className="hx-auth-brand">
            <Image src="/hash_for_gamer_logo.png" alt="" width={40} height={40} priority />
            <div>
              <strong>Hash</strong>
              <span>Cafe dashboard</span>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
