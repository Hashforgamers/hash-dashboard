"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BadgeCheck, Building2, LogOut, Trophy, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HashLoader } from "@/components/ui/hash-loader";
import { clearHostToken, hostApi, hostToken, type HostRole, type HostStatus, type Me } from "@/lib/organizer-api";
import { atLeast } from "@/lib/organizer-setup";
import { cn } from "@/lib/utils";
import { problem } from "./ui";

const Context = createContext<{ me: Me; setMe: (me: Me) => void; can: (role: HostRole) => boolean } | null>(null);
export const useHost = () => useContext(Context)!;

export const STATUS: Record<HostStatus, { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }> = {
  draft: { label: "Not verified", tone: "neutral" }, submitted: { label: "Being checked", tone: "info" }, verified: { label: "Verified", tone: "success" },
  rejected: { label: "Needs changes", tone: "warning" }, suspended: { label: "Suspended", tone: "danger" },
};
const NAV = [
  { href: "/organizer", label: "Tournaments", icon: Trophy, on: (path: string) => path === "/organizer" || path.startsWith("/organizer/tournaments") },
  { href: "/organizer/profile", label: "Organization", icon: Building2, on: (path: string) => path === "/organizer/profile" },
  { href: "/organizer/team", label: "Team", icon: Users, on: (path: string) => path === "/organizer/team" },
];

export function OrganizerShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname() || "";
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setMe(await hostApi<Me>("/me")); } catch (cause) { setError(problem(cause)); }
  }, []);
  useEffect(() => { if (hostToken()) void load(); else router.replace("/organizer/login"); }, [load, router]);

  if (!me) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background text-center">
        {error ? <><p role="alert" className="text-[13px] text-red-300">{error}</p><Button variant="outline" onClick={load}>Try again</Button></> : <HashLoader label="Opening your workspace…" />}
      </div>
    );
  }
  const { organizer, member } = me;
  const status = STATUS[organizer.status];
  return (
    <Context.Provider value={{ me, setMe, can: (role) => atLeast(member.role, role) }}>
      <div className="workspace-ui min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 sm:px-6">
            <Link href="/organizer" className="flex min-w-0 items-center gap-2.5">
              <Image src="/hash_for_gamer_logo.png" alt="Hash" width={30} height={30} className="rounded-lg" />
              <span className="max-w-[200px] truncate text-sm font-semibold">{organizer.name || "Tournament host"}</span>
              <Badge variant={status.tone}>{organizer.status === "verified" && <BadgeCheck className="mr-1 h-3 w-3" />}{status.label}</Badge>
            </Link>
            <nav aria-label="Workspace" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
              {NAV.map(({ href, label, icon: Icon, on }) => (
                <Link key={href} href={href} aria-current={on(path) ? "page" : undefined}
                  className={cn("inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium", on(path) ? "bg-white/[0.09] text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground")}>
                  <Icon className="h-4 w-4" />{label}
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <span className="hidden max-w-[200px] truncate md:block">{member.name || member.email}</span>
              <Button variant="ghost" size="sm" onClick={() => { clearHostToken(); router.replace("/organizer/login"); }}><LogOut />Sign out</Button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6">
          {organizer.status === "suspended" && (
            <div role="status" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-[13px] text-red-100">
              <p className="font-semibold">Hash has suspended this account</p>
              <p className="mt-0.5">{organizer.review_note || "Contact Hash support."}</p>
              <p className="mt-0.5 text-red-100/80">You can still see everything, cancel tournaments and mark prizes as paid.</p>
            </div>
          )}
          {children}
        </main>
      </div>
    </Context.Provider>
  );
}
