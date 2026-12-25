"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Shield, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/app/components/auth/auth-shell";
import { problem } from "@/app/components/organizer/ui";
import { hostApi, hostToken, saveHostToken } from "@/lib/organizer-api";
import { emailError } from "@/lib/validation";

const ABOUT = {
  label: "For tournament hosts", title: "Run your esports tournament from one place.",
  points: ["Entries, brackets, groups and points tables", "Room IDs sent only to the teams that play", "A verified page that shows the prizes you paid"],
};

export default function OrganizerLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (hostToken()) router.replace("/organizer"); }, [router]);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const attempt = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); } catch (cause) { setError(problem(cause)); setBusy(false); return; }
    setBusy(false);
  };
  const send = () => attempt(async () => {
    const bad = emailError(email.trim());
    if (bad) throw new Error(bad);
    const { resend_in } = await hostApi<{ resend_in: number }>("/auth/code", "POST", { email: email.trim() });
    setSent(true);
    setCode("");
    setWait(resend_in);
  });
  const verify = () => attempt(async () => {
    const { token } = await hostApi<{ token: string }>("/auth/verify", "POST", { email: email.trim(), code });
    saveHostToken(token);
    router.replace("/organizer");
  });

  return (
    <AuthShell about={ABOUT}>
      <h1>{sent ? "Check your email" : "Sign in or join"}</h1>
      <p className="hx-auth-lede">{sent ? <>We sent a 6-digit code to <strong>{email.trim()}</strong>.</> : "Enter your email and we send you a code. No password needed. A new email starts a new host account."}</p>
      {error && <div className="hx-notice-bad" role="alert"><Shield className="h-4 w-4" /><span>{error}</span></div>}
      <form className="grid gap-3.5" onSubmit={(e) => { e.preventDefault(); void (sent ? verify() : send()); }}>
        {sent ? (
          <label className="grid gap-1.5">
            <span className="hx-field-label">Code</span>
            <input key="code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" className="hx-input w-full tracking-[0.4em]"
              value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} />
          </label>
        ) : (
          <label className="grid gap-1.5">
            <span className="hx-field-label">Email</span>
            <input key="email" type="email" autoComplete="email" maxLength={254} placeholder="you@yourteam.com" className="hx-input w-full"
              value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} />
          </label>
        )}
        <button type="submit" className="hx-button primary wide mt-1" disabled={busy || (sent && code.length !== 6)}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{sent ? "Sign in" : "Send code"}{!busy && <ArrowRight className="h-4 w-4" />}
        </button>
        {sent && (
          <div className="flex justify-between text-xs">
            <button type="button" className="hx-link" onClick={() => { setSent(false); setError(""); }}>Use another email</button>
            <button type="button" className="hx-link disabled:opacity-50" disabled={busy || wait > 0} onClick={send}>{wait ? `Send again in ${wait}s` : "Send again"}</button>
          </div>
        )}
      </form>
      <small className="hx-auth-foot"><ShieldCheck className="h-3.5 w-3.5" />Hash checks every host before their tournaments go public.</small>
      <small className="hx-auth-foot"><span>You run a gaming cafe? <Link href="/login" className="hx-link">Cafe sign-in</Link></span></small>
    </AuthShell>
  );
}
