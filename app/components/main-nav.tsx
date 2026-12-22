"use client";

import { Fragment, useEffect, useRef } from "react";
import Link from "@/components/ui/app-link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  MonitorPlay,
  Monitor,
  Receipt,
  Gamepad2,
  Users,
  DollarSign,
  UtensilsCrossed,
  Ticket,
  ShoppingBag,
  Laptop,
  Trophy,
  Shield,
  Settings,
  Star,
  Wallet,
  Baby,
  Instagram,
  BarChart3,
  Tv,
} from "lucide-react";
import { useAccess } from "@/app/context/AccessContext";
import { Permission } from "@/lib/rbac";
import { GAMERS_PATHS, useGamersSections } from "@/app/components/gamers-tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface MainNavProps extends React.HTMLAttributes<HTMLElement> {
  onItemClick?: () => void;
  /** Icon rail: labels move into tooltips and group labels become separators. */
  collapsed?: boolean;
}

interface NavItem {
  href: string;
  icon: any;
  label: string;
  permission: Permission;
  section: string;
  /** Shown only to the cafe owner (role "owner"), whatever the permission matrix says. */
  ownerOnly?: boolean;
  /** "gamers": opens the first Gamers tab this person can use, and stays active on all of them. */
  group?: "gamers";
}

export const navItems: NavItem[] = [
  // Today: what the front desk works from all day.
  {href:"/dashboard",icon:MonitorPlay,label:"Front Desk",permission:"dashboard.view",section:"Today"},
  {href:"/transaction",icon:Receipt,label:"Transactions",permission:"transactions.view",section:"Today"},
  {href:"/analytics",icon:BarChart3,label:"Analytics",permission:"dashboard.view",section:"Today",ownerOnly:true},
  // Café floor: stations, PCs, prices and what the cafe sells.
  {href:"/gaming",icon:Laptop,label:"Gaming Stations",permission:"gaming.manage",section:"Café floor"},
  {href:"/pc-kiosk",icon:Monitor,label:"PC Kiosk",permission:"gaming.manage",section:"Café floor"},
  {href:"/ps-tv",icon:Tv,label:"PS TV",permission:"gaming.manage",section:"Café floor"},
  {href:"/console-pricing",icon:DollarSign,label:"Pricing & Offers",permission:"pricing.manage",section:"Café floor"},
  {href:"/games",icon:Gamepad2,label:"Games",permission:"games.manage",section:"Café floor"},
  {href:"/manage-extraservice",icon:UtensilsCrossed,label:"Food & Extras",permission:"extras.manage",section:"Café floor"},
  {href:"/store",icon:ShoppingBag,label:"Shop",permission:"store.manage",section:"Café floor"},
  // Gamers: people, their money and their passes.
  // One item for Gamers, Gamer Credit and Kid Accounts; the page shows them as tabs (gamers-tabs.tsx).
  {href:"/know-your-gamers",icon:Users,label:"Gamers",permission:"gamers.view",section:"Gamers",group:"gamers"},
  {href:"/pass",icon:Ticket,label:"Passes & Memberships",permission:"passes.manage",section:"Gamers"},
  // Grow your café: bringing more gamers in.
  {href:"/tournaments",icon:Trophy,label:"Tournaments",permission:"tournaments.manage",section:"Grow your café"},
  {href:"/reviews",icon:Star,label:"Reviews",permission:"reviews.manage",section:"Grow your café"},
  {href:"/instagram",icon:Instagram,label:"Instagram",permission:"account.manage",section:"Grow your café"},
];

/** ⌘K search: every sidebar page, plus the Gamers tabs that are no longer sidebar items. */
export const searchItems: NavItem[] = navItems.flatMap((item) => item.group !== "gamers" ? [item] : [
  item,
  {href:"/gamers-credit",icon:Wallet,label:"Gamer Credit",permission:"credit.manage",section:"Gamers"},
  {href:"/kid-accounts",icon:Baby,label:"Kid Accounts",permission:"wallet.topup",section:"Gamers"},
]);

function NavLink({ href, icon: Icon, label, active, collapsed, onClick }: { href: string; icon: any; label: string; active: boolean; collapsed: boolean; onClick?: () => void }) {
  const link = (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      data-active={active || undefined}
      className={cn("shell-nav-item", collapsed && "shell-nav-item-collapsed")}
    >
      <Icon className="shell-nav-icon" aria-hidden="true" />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>{label}</TooltipContent>
    </Tooltip>
  );
}

function SectionLabel({ label, collapsed, first }: { label: string; collapsed: boolean; first?: boolean }) {
  if (collapsed) return first ? null : <div role="separator" className="shell-nav-separator" />;
  return <p className="shell-nav-section">{label}</p>;
}

export function MainNav({ className, onItemClick, collapsed = false, ...props }: MainNavProps) {
  const pathname = usePathname();
  const activeHref = pathname;
  const { can, activeStaff } = useAccess();
  const scrollRef = useRef<HTMLDivElement>(null);

  // On short screens the lower sections sit below the fold: keep the current page's link in view.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const box = scrollRef.current;
      const link = box?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!box || !link) return;
      const top = link.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (top < box.scrollTop || top + link.offsetHeight > box.scrollTop + box.clientHeight) {
        box.scrollTop = Math.max(0, top - box.clientHeight / 2);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, activeStaff]);

  const canShowItem = (permission: Permission) => {
    const onSelectCafeRoute = pathname === "/select-cafe" || pathname?.startsWith("/select-cafe/");
    if (!activeStaff) return true;
    if (permission === "cafe.switch") return true;
    if (onSelectCafeRoute) return true;
    return can(permission);
  };

  // Gamers item: first tab this person can open (plan and role), active on every Gamers tab.
  const gamersSections = useGamersSections();
  const items = navItems.flatMap((item) => {
    if (item.group !== "gamers") return canShowItem(item.permission) ? [item] : [];
    const first = gamersSections[0];
    return first ? [{ ...item, href: first.href }] : [];
  });
  const isActive = (item: NavItem) => item.group === "gamers"
    ? GAMERS_PATHS.some((p) => activeHref === p || Boolean(activeHref?.startsWith(`${p}/`)))
    : activeHref === item.href || Boolean(activeHref?.startsWith(`${item.href}/`));

  const adminItems = [
    can("staff.manage") && { href: "/employee-access", icon: Shield, label: "Team Access" },
    can("account.manage") && { href: "/account", icon: Settings, label: "Settings" },
  ].filter(Boolean) as { href: string; icon: any; label: string }[];

  return (
    <nav
      aria-label="Main"
      className={cn("dashboard-nav flex min-h-0 flex-col", className)}
      {...props}
    >
      <div ref={scrollRef} className="shell-nav-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {items
          .filter((item) => !(item.ownerOnly && (activeStaff?.role || "owner") !== "owner"))
          .map((item, index, list) => (
            <Fragment key={item.group || item.href}>
              {(index === 0 || list[index - 1].section !== item.section) && (
                <SectionLabel label={item.section} collapsed={collapsed} first={index === 0} />
              )}
              <NavLink href={item.href} icon={item.icon} label={item.label} active={isActive(item)} collapsed={collapsed} onClick={onItemClick} />
            </Fragment>
          ))}
      </div>

      {adminItems.length > 0 && (
        <div className="shell-nav-footer shrink-0">
          <SectionLabel label="Admin" collapsed={collapsed} />
          {adminItems.map((item) => (
            <NavLink key={item.href} {...item} active={pathname === item.href || Boolean(pathname?.startsWith(`${item.href}/`))} collapsed={collapsed} onClick={onItemClick} />
          ))}
        </div>
      )}
    </nav>
  );
}
