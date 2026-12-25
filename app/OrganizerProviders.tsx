"use client";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmDialogHost } from "./components/confirm-dialog";

/** Everything under /organizer. None of the cafe providers, so no cafe session, socket or plan is needed here. */
export default function OrganizerProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" forcedTheme="dark" enableSystem={false}>
      {children}<ConfirmDialogHost /><Toaster theme="dark" position="top-right" richColors closeButton />
    </ThemeProvider>
  );
}
