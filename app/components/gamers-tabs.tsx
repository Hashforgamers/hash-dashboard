"use client"
import Link from "@/components/ui/app-link"
import { usePathname } from "next/navigation"
import { Baby, Users, Wallet } from "lucide-react"
import { useAccess } from "@/app/context/AccessContext"
import { useSubscription } from "@/app/context/SubscriptionContext"
import type { Permission } from "@/lib/rbac"
import { cn } from "@/lib/utils"

/** Gamers, Gamer Credit and Kid Accounts are one sidebar item ("Gamers") with these tabs. Each keeps its
 * own page, link, permission and plan check; the tabs only link them together. */
export const GAMERS_SECTIONS: { href: string; label: string; icon: typeof Users; permission: Permission; feature?: string }[] = [
  { href: "/know-your-gamers", label: "All gamers", icon: Users, permission: "gamers.view", feature: "analytics" },
  { href: "/gamers-credit", label: "Credit & dues", icon: Wallet, permission: "credit.manage" },
  { href: "/kid-accounts", label: "Kid accounts", icon: Baby, permission: "wallet.topup" },
]
export const GAMERS_PATHS = GAMERS_SECTIONS.map(s => s.href)

/** The Gamers tabs this person can open: their role allows it and, where a page needs a plan feature, the plan has it. */
export function useGamersSections() {
  const { can, activeStaff } = useAccess()
  const { status } = useSubscription()
  return GAMERS_SECTIONS.filter(s => (!activeStaff || can(s.permission))
    && (!s.feature || !status?.entitlements || status.entitlements.includes(s.feature)))
}

export function GamersTabs() {
  const pathname = usePathname()
  const sections = useGamersSections()
  if (sections.length < 2) return null
  return (
    <nav aria-label="Gamers" className="flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.025] p-1 [scrollbar-width:none]">
      {sections.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname?.startsWith(`${href}/`)
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={cn("inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-150",
              active ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground")}>
            <Icon className={cn("h-4 w-4", active ? "text-primary" : "opacity-80")} />{label}
          </Link>
        )
      })}
    </nav>
  )
}
