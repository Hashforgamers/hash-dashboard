"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Loader2, MonitorPlay, Shield, Sparkles, Store } from "lucide-react";
import { AuthShell } from "@/app/components/auth/auth-shell";
import { AuthSteps } from "@/app/components/auth/auth-steps";
import { LOGIN_URL } from "@/src/config/env";
import { DEMO_OWNER_PIN, PS_TV_DEMO_URL, SIGNUP_URL, clearDemoSession, storeDemoLoginToken } from "@/lib/demo";

/** Login screen of the public demo: one button, no credentials. */
export function DemoLogin() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function startDemo() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${LOGIN_URL}/api/auth/demo-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.status !== "success" || !Array.isArray(result.vendors) || !result.token) {
        throw new Error(result.message || "The demo is not available right now. Try again in a minute.");
      }
      localStorage.clear();
      clearDemoSession();
      storeDemoLoginToken(result.token);
      localStorage.setItem("vendors", JSON.stringify(result.vendors));
      localStorage.setItem("vendor_login_email", "demo@hashforgamers.com");
      localStorage.setItem("vendor_account_email", "demo@hashforgamers.com");
      // The select-cafe step needs a session marker; the demo token itself is sent
      // with validatePin and replaced by the cafe token it answers.
      localStorage.setItem("jwtToken", result.token);
      localStorage.setItem("tokenExpiration", String(Date.now() + Number(result.expires_in || 7200) * 1000));
      toast.success("Demo started");
      window.location.replace("/select-cafe");
    } catch (err: any) {
      const message = err?.message || "The demo is not available right now.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <AuthSteps current={1} />
      <h1>Try the Hash cafe dashboard</h1>
      <p className="hx-auth-lede">
        Explore a real cafe setup: stations, games, pricing and slots. Nothing you do is saved.
      </p>

      {error && (
        <div className="hx-notice-bad" role="alert">
          <Shield className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      <button type="button" onClick={startDemo} disabled={loading} className="hx-button primary wide mt-1">
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Starting demo…
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            Try Demo
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>

      <a className="hx-button wide" href={SIGNUP_URL} target="_blank" rel="noopener">
        <Store className="h-4 w-4" />
        Have a cafe? Sign up your cafe
        <ArrowRight className="h-4 w-4" />
      </a>

      <small className="hx-auth-foot">
        Owner PIN for the demo cafes: <strong>{DEMO_OWNER_PIN}</strong>. Staff PINs are the ones you create
        in Staff, and last only for this browser tab.
      </small>
      <a className="hx-link" href={PS_TV_DEMO_URL} target="_blank" rel="noopener noreferrer">
        <MonitorPlay className="mr-1 inline h-4 w-4" />
        PS TV software demo
      </a>
      <p className="hx-auth-copyright">© {new Date().getFullYear()} Hash for Gamers</p>
    </AuthShell>
  );
}
