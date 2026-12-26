"use client";

import { useState } from "react";
import { Activity, BellRing, Building2, Calendar, ChevronRight, Clock, CreditCard, DollarSign, FileCheck, Gamepad2, Globe, ImageIcon, Keyboard, Laptop, LifeBuoy, type LucideIcon, Monitor, QrCode, Receipt, Search, Shield, Timer, UserPlus, UtensilsCrossed, Wallet, X } from "lucide-react";
import Link from "@/components/ui/app-link";
import { Input } from "@/components/ui/input";
import { DEMO_MODE } from "@/lib/demo";
import { searchSettings } from "@/lib/settings-search";

export type SettingItem = {
  icon: LucideIcon;
  /** Doubles as the ?section= slug, so keep it stable. */
  label: string;
  /** Shown instead of the label. */
  title?: string;
  description: string;
  /** Other words a cafe owner may type for it. */
  keywords?: string;
};

export const SETTINGS_GROUPS: { title: string; items: SettingItem[] }[] = [
  { title: "Your café", items: [
    { icon: Building2, label: "Business Details", title: "Name, phone & address", description: "Café name, phone, website and map pin", keywords: "business details location contact number map display" },
    { icon: Clock, label: "Operating Hours", title: "Opening hours", description: "Opening and closing times, days off", keywords: "operating timing timings open close holiday closed 24 slot duration" },
    { icon: ImageIcon, label: "Cafe Gallery", title: "Photos", description: "Pictures gamers see on your page", keywords: "gallery images upload" },
    { icon: Globe, label: "About & Social Accounts", title: "About & social accounts", description: "Instagram, WhatsApp and a few words about you", keywords: "youtube facebook discord x twitter google reviews description bio links" },
    { icon: QrCode, label: "Booking Link & QR", title: "Booking link & QR", description: "Share your link or print a QR poster", keywords: "poster print share website" },
    { icon: FileCheck, label: "Verified Documents", title: "Documents", description: "Registration, ID, tax and bank proof", keywords: "verified kyc pan aadhaar gst certificate upload" },
  ] },
  { title: "Bookings & payments", items: [
    { icon: CreditCard, label: "Payment Methods", title: "Ways to pay", description: "Choose how gamers can pay you", keywords: "payment methods upi cash card online pay at cafe pass" },
    { icon: QrCode, label: "Self QR & Wallet", title: "Your UPI QR & wallet", description: "Your own QR, gamer wallet and auto-extend", keywords: "self qr upi wallet auto extend scan" },
    { icon: Timer, label: "Session Timing", title: "Session timing", description: "When sessions start, end and what happens if a gamer leaves early", keywords: "early unused time grace flex" },
    { icon: DollarSign, label: "GST Setup", title: "GST", description: "GST number and tax rate on bills", keywords: "gst setup tax gstin invoice" },
  ] },
  { title: "Money from Hash", items: [
    { icon: Building2, label: "Bank Details", title: "Bank account", description: "Where Hash sends your money", keywords: "bank details ifsc upi account number" },
    { icon: Wallet, label: "Payout History", title: "Payouts", description: "Money sent to your bank", keywords: "payout history transfer received" },
    { icon: Receipt, label: "Settlement Report", title: "Settlement report", description: "What you earned and what is due", keywords: "commission due earnings" },
    ...(DEMO_MODE ? [] : [{ icon: Calendar, label: "Subscription Details", title: "Your Hash plan", description: "Plan, renewal date and invoices", keywords: "subscription details renew billing upgrade" }]),
  ] },
  { title: "Security, alerts & help", items: [
    { icon: BellRing, label: "Notification Preferences", title: "Notifications", description: "WhatsApp messages and booking alerts", keywords: "notification preferences sound alert whatsapp" },
    { icon: Shield, label: "Owner Security", title: "Password & PIN", description: "Change your password or owner PIN", keywords: "owner security login" },
    { icon: Activity, label: "Staff Activity", title: "Staff activity", description: "What your team did and when", keywords: "log audit employee" },
    { icon: Clock, label: "Time Format", title: "Time format", description: "12-hour or 24-hour clock", keywords: "am pm" },
    { icon: Keyboard, label: "Keyboard Shortcuts", title: "Keyboard shortcuts", description: "Book faster from the keyboard", keywords: "keys hotkeys" },
    { icon: LifeBuoy, label: "Report an issue", title: "Get help", description: "Report a problem to the Hash team", keywords: "report issue support contact" },
  ] },
];

/** Things owners look for here that have their own page. Shown in search only. */
const OTHER_PAGES = [
  { icon: DollarSign, label: "Prices & offers", description: "Opens Pricing & Offers", keywords: "price pricing rate discount happy hour", href: "/console-pricing", permission: "pricing.manage" },
  { icon: Laptop, label: "Gaming stations", description: "Opens Gaming Stations", keywords: "add pc console playstation xbox station remove", href: "/gaming", permission: "gaming.manage" },
  { icon: UserPlus, label: "Staff & access", description: "Opens Team Access", keywords: "employee team permission role add staff pin", href: "/employee-access", permission: "staff.manage" },
  { icon: UtensilsCrossed, label: "Food & extras menu", description: "Opens Food & Extras", keywords: "menu snacks drinks controller", href: "/manage-extraservice", permission: "extras.manage" },
  { icon: Monitor, label: "PC kiosk settings", description: "Opens PC Kiosk", keywords: "launcher lock screen wallpaper", href: "/pc-kiosk?tab=settings", permission: "pc.kiosk" },
  { icon: Gamepad2, label: "Games list", description: "Opens Games", keywords: "game install library", href: "/games", permission: "games.manage" },
];

export const settingTitle = (label: string) => {
  const item = SETTINGS_GROUPS.flatMap((group) => group.items).find((entry) => entry.label === label);
  return item?.title || label;
};

const TILE = "account-tile flex w-full min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function TileBody({ icon: Icon, name, text }: { icon: LucideIcon; name: string; text: string }) {
  return (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{name}</span>
        <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
}

export function SettingsHome({ allowed, can, current, onOpen, children }: {
  allowed: (label: string) => boolean;
  can: (permission: any) => boolean;
  /** What is saved now, by label. Shown instead of the description. */
  current: Record<string, string>;
  onOpen: (label: string) => void;
  /** The cafe card, between the search box and the list. */
  children?: React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const groups = SETTINGS_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => allowed(item.label)) })).filter((group) => group.items.length);
  const searching = query.trim().length > 0;
  const results = searching
    ? searchSettings<SettingItem & { href?: string }>([...groups.flatMap((group) => group.items), ...OTHER_PAGES.filter((page) => can(page.permission))], query)
    : [];

  const tile = (item: SettingItem & { href?: string }) => item.href
    ? <Link key={item.label} href={item.href} className={TILE}><TileBody icon={item.icon} name={item.label} text={item.description} /></Link>
    : <button key={item.label} type="button" data-label={item.label} className={TILE} onClick={() => onOpen(item.label)}><TileBody icon={item.icon} name={item.title || item.label} text={current[item.label] || item.description} /></button>;

  return (
    <div className="space-y-5 pt-1" data-settings="home">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
          aria-label="Search settings" placeholder="What do you want to change? Try “timings”, “UPI” or “photos”" className="account-search pl-10 pr-10" autoComplete="off" />
        {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
      </div>

      {searching ? (
        <section aria-live="polite">
          {results.length
            ? <div className="account-tiles grid gap-2">{results.map(tile)}</div>
            : (
              <div className="rounded-xl border border-border bg-card p-6 text-center">
                <p className="text-sm text-foreground">Nothing found for “{query.trim()}”.</p>
                <button type="button" onClick={() => onOpen("Report an issue")} className="mt-2 text-primary hover:underline">Ask the Hash team</button>
              </div>
            )}
        </section>
      ) : (
        <>
          {children}
          {groups.map((group) => (
            <section key={group.title}>
              <h2 className="mb-2 text-sm font-semibold text-foreground">{group.title}</h2>
              <div className="account-tiles grid gap-2">{group.items.map(tile)}</div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
