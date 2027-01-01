"use client";

import { useState } from "react";
import { Activity, BellRing, Building2, Calendar, ChevronRight, Clock, CreditCard, DollarSign, FileCheck, Gamepad2, Globe, ImageIcon, Keyboard, Laptop, LifeBuoy, type LucideIcon, Monitor, MonitorCheck, QrCode, Receipt, Search, Shield, Timer, UserPlus, UtensilsCrossed, Wallet, X } from "lucide-react";
import Link from "@/components/ui/app-link";
import { Input } from "@/components/ui/input";
import { DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { searchSettings } from "@/lib/settings-search";

export type SettingItem = {
  icon: LucideIcon;
  /** Doubles as the ?section= slug, so keep it stable. */
  label: string;
  /** Shown instead of the label. */
  title?: string;
  description: string;
  /** Under the title of the opened setting. The description when left out. */
  intro?: string;
  /** Other words a cafe owner may type for it. */
  keywords?: string;
};

export const SETTINGS_GROUPS: { title: string; items: SettingItem[] }[] = [
  { title: "Your café", items: [
    { icon: Building2, label: "Business Details", title: "Name, phone & address", description: "Café name, phone, website and map pin", intro: "Shown to gamers on the Hash app and website.", keywords: "business details location contact number map display" },
    { icon: Clock, label: "Operating Hours", title: "Opening hours", description: "Opening and closing times, days off", intro: "Gamers can book only while you are open. Bookings you already have are kept.", keywords: "operating timing timings open close holiday closed 24 slot duration" },
    { icon: ImageIcon, label: "Cafe Gallery", title: "Photos", description: "Pictures gamers see on your page", keywords: "gallery images upload" },
    { icon: Globe, label: "About & Social Accounts", title: "About & social accounts", description: "Instagram, WhatsApp and a few words about you", intro: "Shown to gamers on your booking page. Fill in only what you use.", keywords: "youtube facebook discord x twitter google reviews description bio links" },
  ] },
  { title: "Bookings & payments", items: [
    { icon: QrCode, label: "Booking Link & QR", title: "Booking link & QR", description: "Share your link or print a QR poster", intro: "Gamers open this link or scan the QR to book a slot at your café.", keywords: "poster print share website" },
    { icon: MonitorCheck, label: "Stations Open for Booking", title: "Stations open for booking", description: "How many go online, and stations out of service", intro: "Choose how many of each type gamers can book on the Hash app and website at the same time. A station that is out of service cannot be booked anywhere, front desk included.", keywords: "online app website hide limit pc console playstation xbox vr broken repair maintenance not working stop" },
    { icon: CreditCard, label: "Payment Methods", title: "Ways to pay", description: "Choose how gamers can pay you", intro: "Turn on the ways gamers can pay you for bookings.", keywords: "payment methods upi cash card online pay at cafe pass" },
    { icon: QrCode, label: "Self QR & Wallet", title: "Your UPI QR & wallet", description: "Your own QR, gamer wallet and auto-extend", intro: "Let gamers start and pay for sessions themselves.", keywords: "self qr upi wallet auto extend scan" },
    { icon: Timer, label: "Session Timing", title: "Session timing", description: "Start and end times, leaving early, extra time and round off", intro: "When desk sessions may start and end, what happens to time a gamer did not play, and whether extra time is charged or rounded off.", keywords: "early unused time grace flex extra time overtime charge past booked end round off roundoff waive" },
  ] },
  { title: "Money from Hash", items: [
    { icon: Building2, label: "Bank Details", title: "Bank account", description: "Where Hash sends your money", keywords: "bank details ifsc upi account number" },
    { icon: Wallet, label: "Payout History", title: "Payouts", description: "Money sent to your bank", keywords: "payout history transfer received" },
    { icon: Receipt, label: "Settlement Report", title: "Settlement report", description: "What you earned and what is due", intro: "What Hash collected for you, the app fee, payouts sent and what is still pending, by day.", keywords: "commission due earnings" },
    ...(DEMO_MODE ? [] : [{ icon: Calendar, label: "Subscription Details", title: "Your Hash plan", description: "Plan, renewal date and invoices", intro: "Your plan, monthly renewals, PC licences and invoices.", keywords: "subscription details renew billing upgrade" }]),
  ] },
  { title: "Business & security", items: [
    { icon: DollarSign, label: "GST Setup", title: "GST", description: "GST number and tax rate on bills", intro: "Your GST details for bills and reports.", keywords: "gst setup tax gstin invoice" },
    { icon: FileCheck, label: "Verified Documents", title: "Documents", description: "Registration, ID, tax and bank proof", intro: "Registration, ID, tax and bank proof of your café. Hash checks each one.", keywords: "verified kyc pan aadhaar gst certificate upload" },
    { icon: Shield, label: "Owner Security", title: "Password & PIN", description: "Change your password or owner PIN", keywords: "owner security login" },
    { icon: Activity, label: "Staff Activity", title: "Staff activity", description: "What your team did and when", intro: "What your team did, and the payments they recorded.", keywords: "log audit employee" },
  ] },
  { title: "Alerts & help", items: [
    { icon: BellRing, label: "Notification Preferences", title: "Notifications", description: "WhatsApp messages and booking alerts", intro: "WhatsApp messages to gamers, and booking alerts in this dashboard.", keywords: "notification preferences sound alert whatsapp" },
    { icon: Clock, label: "Time Format", title: "Time format", description: "12-hour or 24-hour clock", intro: "How booking times are shown and typed in this dashboard. Bookings, the gamer app and kiosks are not affected.", keywords: "am pm" },
    { icon: Keyboard, label: "Keyboard Shortcuts", title: "Keyboard shortcuts", description: "Book faster from the keyboard", keywords: "keys hotkeys" },
    { icon: LifeBuoy, label: "Report an issue", title: "Get help", description: "Report a problem to the Hash team", intro: "Tell the Hash team what is wrong and follow the answer here.", keywords: "report issue support contact" },
  ] },
];

/** Things owners look for here that have their own page. Shown in search only. */
const OTHER_PAGES = [
  { icon: DollarSign, label: "Prices & offers", description: "Opens Pricing & Offers", keywords: "price pricing rate discount happy hour", href: "/console-pricing", permission: "pricing.manage" },
  { icon: Laptop, label: "Gaming stations", description: "Opens Gaming Stations", keywords: "add pc console playstation xbox station remove", href: "/gaming", permission: "gaming.manage" },
  { icon: UserPlus, label: "Staff & access", description: "Opens Team Access", keywords: "employee team permission role add staff pin", href: "/employee-access", permission: "staff.manage" },
  { icon: UtensilsCrossed, label: "Food & extras menu", description: "Opens Food & Extras", keywords: "menu snacks drinks controller", href: "/manage-extraservice", permission: "extras.manage" },
  { icon: Monitor, label: "PC kiosk settings", description: "Opens PC Kiosk", keywords: "launcher lock screen wallpaper", href: "/pc-kiosk?tab=settings", permission: "pc.kiosk" },
  { icon: Monitor, label: "Staff test time", description: "Opens PC Kiosk", keywords: "timer minutes staff test game screen kiosk", href: "/pc-kiosk?tab=staff_test", permission: "pc.kiosk" },
  { icon: Gamepad2, label: "Games list", description: "Opens Games", keywords: "game install library", href: "/games", permission: "games.manage" },
];

/** The heading every opened setting starts with, in the same words as the list. */
export function SettingHeading({ label }: { label: string }) {
  const item = SETTINGS_GROUPS.flatMap((group) => group.items).find((entry) => entry.label === label);
  if (!item) return null;
  return (
    <header>
      <h2 className="account-heading font-semibold text-foreground">{item.title || label}</h2>
      <p className="mt-0.5 text-muted-foreground">{item.intro || `${item.description}.`}</p>
    </header>
  );
}

/** All settings beside the open one, so moving between them takes one click. Wide screens only. */
export function SettingsList({ allowed, active, onOpen }: { allowed: (label: string) => boolean; active: string; onOpen: (label: string) => void }) {
  return (
    <nav aria-label="Settings" className="account-list hidden lg:block">
      {SETTINGS_GROUPS.map((group) => {
        const items = group.items.filter((item) => allowed(item.label));
        return items.length > 0 && (
          <div key={group.title} className="mb-3 last:mb-0">
            <p className="px-2 pb-1 text-xs text-muted-foreground">{group.title}</p>
            {items.map(({ icon: Icon, label, title }) => (
              <button key={label} type="button" onClick={() => onOpen(label)} aria-current={active === label ? "page" : undefined}
                className={cn("flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active === label ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                <Icon className={cn("h-4 w-4 shrink-0", active === label && "text-primary")} aria-hidden /><span className="truncate">{title || label}</span>
              </button>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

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
