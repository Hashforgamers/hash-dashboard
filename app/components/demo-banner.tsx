"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DEMO_MODE, PS_TV_DEMO_URL, SIGNUP_URL, demoOverlay } from "@/lib/demo";

/** Always-visible strip on demo.hashforgamers.com. Renders nothing elsewhere. */
export function DemoBanner() {
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    if (!DEMO_MODE) return;
    setChanges(demoOverlay().length);
    const onWrite = () => {
      setChanges(demoOverlay().length);
      toast.info("Demo mode: changes are not saved", { id: "demo-write", duration: 2500 });
    };
    window.addEventListener("demo:write", onWrite);
    return () => window.removeEventListener("demo:write", onWrite);
  }, []);

  if (!DEMO_MODE) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-400 px-3 py-1.5 text-center text-xs font-semibold text-black"
    >
      <span>Demo mode: nothing is saved{changes ? ` (${changes} change${changes === 1 ? "" : "s"} this session)` : ""}</span>
      <a className="underline underline-offset-2" href={PS_TV_DEMO_URL} target="_blank" rel="noopener noreferrer">
        PS TV software demo
      </a>
      <a
        className="rounded-full bg-black px-2.5 py-0.5 text-amber-300 hover:bg-neutral-800"
        href={SIGNUP_URL}
        target="_blank"
        rel="noopener"
      >
        Like it? Set up your cafe →
      </a>
    </div>
  );
}
