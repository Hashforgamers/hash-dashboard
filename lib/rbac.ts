export type Permission =
  | "wallet.topup"
  | "wallet.refund"
  | "wallet.adjust"
  | "dashboard.view"
  | "gaming.manage"
  | "booking.manage"
  | "transactions.view"
  | "extras.manage"
  | "gamers.view"
  | "pricing.manage"
  | "credit.manage"
  | "passes.manage"
  | "store.manage"
  | "games.manage"
  | "tournaments.manage"
  | "reviews.manage"
  | "account.manage"
  | "staff.manage"
  | "subscription.manage"
  | "cafe.switch"
  | "pc.control"
  | "pc.unlock"
  | "pc.kiosk"
  | "tv.manage";

export type StaffRole = "owner" | "manager" | "staff";

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  owner: [
    "wallet.adjust",
    "wallet.topup",
    "wallet.refund",
    "dashboard.view",
    "gaming.manage",
    "booking.manage",
    "transactions.view",
    "extras.manage",
    "gamers.view",
    "pricing.manage",
    "credit.manage",
    "passes.manage",
    "store.manage",
    "games.manage",
    "tournaments.manage",
    "reviews.manage",
    "account.manage",
    "staff.manage",
    "subscription.manage",
    "cafe.switch",
    "pc.control",
    "pc.unlock",
    "pc.kiosk",
    "tv.manage",
  ],
  manager: [
    "wallet.topup",
    "wallet.refund",
    "dashboard.view",
    "gaming.manage",
    "booking.manage",
    "transactions.view",
    "extras.manage",
    "gamers.view",
    "pricing.manage",
    "credit.manage",
    "passes.manage",
    "store.manage",
    "games.manage",
    "tournaments.manage",
    "reviews.manage",
    "cafe.switch",
    "pc.control",
    "pc.unlock",
    "pc.kiosk",
    "tv.manage",
  ],
  staff: [
    "wallet.topup",
    "dashboard.view",
    "booking.manage",
    "gaming.manage",
    "gamers.view",
    "store.manage",
    "games.manage",
    "pc.kiosk",
    "tv.manage",
  ],
};

export interface NavItemPermission {
  href: string;
  permission: Permission;
}

export const NAV_PERMISSION_MAP: NavItemPermission[] = [
  { href: "/cafe-wallet", permission: "wallet.topup" },
  { href: "/dashboard", permission: "dashboard.view" },
  { href: "/analytics", permission: "dashboard.view" },
  { href: "/gaming", permission: "gaming.manage" },
  { href: "/pc-kiosk", permission: "pc.kiosk" },
  { href: "/ps-tv", permission: "tv.manage" },
  { href: "/booking", permission: "booking.manage" },
  { href: "/booking-link", permission: "booking.manage" },
  { href: "/transaction", permission: "transactions.view" },
  { href: "/manage-extraservice", permission: "extras.manage" },
  { href: "/know-your-gamers", permission: "gamers.view" },
  { href: "/console-pricing", permission: "pricing.manage" },
  { href: "/gamers-credit", permission: "credit.manage" },
  { href: "/kid-accounts", permission: "wallet.topup" },
  { href: "/pass", permission: "passes.manage" },
  { href: "/store", permission: "store.manage" },
  { href: "/games", permission: "games.manage" },
  { href: "/tournaments", permission: "tournaments.manage" },
  { href: "/reviews", permission: "reviews.manage" },
  { href: "/instagram", permission: "account.manage" },
  { href: "/select-cafe", permission: "cafe.switch" },
  { href: "/account", permission: "account.manage" },
  { href: "/subscription", permission: "subscription.manage" },
  { href: "/employee-access", permission: "staff.manage" },
];

export function canAccessPath(pathname: string, permissions: Permission[]): boolean {
  const matched = NAV_PERMISSION_MAP.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  if (!matched) {
    return true;
  }
  return permissions.includes(matched.permission);
}
