import { PublicRouteBoundary } from "./PublicRouteBoundary";
import { DemoBanner } from "./components/demo-banner";
import type { Metadata, Viewport } from "next";

import "./globals.css";
import "./premium.css";
import "./workspace.css";
import "./shell.css";
import "./auth.css";

const dashboardBaseUrl =
  process.env.NEXT_PUBLIC_DASHBOARD_URL || "https://dashboard.hashforgamers.com";

export const metadata: Metadata = {
  metadataBase: new URL(dashboardBaseUrl),
  title: {
    default: "Hash For Gamers Dashboard",
    template: "%s | Hash For Gamers Dashboard",
  },
  description: "Gaming cafe operations dashboard by Hash For Gamers.",
  applicationName: "Hash For Gamers Dashboard",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.svg", type: "image/svg+xml", sizes: "any" },
      { url: "/favicon-96x96.png", type: "image/png", sizes: "96x96" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: ["/favicon.ico"],
  },
  openGraph: {
    title: "Hash For Gamers Dashboard",
    description: "Gaming cafe operations dashboard by Hash For Gamers.",
    url: dashboardBaseUrl,
    siteName: "Hash For Gamers",
    type: "website",
    images: [
      {
        url: "/web-app-manifest-512x512.png",
        width: 512,
        height: 512,
        alt: "Hash For Gamers",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Hash For Gamers Dashboard",
    description: "Gaming cafe operations dashboard by Hash For Gamers.",
    images: ["/web-app-manifest-512x512.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0b0d12" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d12" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body className="bg-background text-foreground">
        <DemoBanner />
        <PublicRouteBoundary>{children}</PublicRouteBoundary>
      </body>
    </html>
  );
}
