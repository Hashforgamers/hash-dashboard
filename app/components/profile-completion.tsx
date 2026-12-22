"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "@/components/ui/app-link"
import { Check, ChevronDown, ChevronUp, ClipboardCheck, X } from "lucide-react"
import { useApiClient } from "@/app/hooks/useApiClient"
import { DASHBOARD_URL } from "@/src/config/env"

// "Complete your profile": self-onboarding only asks what creating the cafe needs
// (hash-self-onboarding, 3 steps). Everything else is asked here, after the owner is in.
// Each item links to the My Account section that already handles it (?section=<slug>).

const REQUIRED_DOCUMENTS = [
  "business_registration",
  "owner_identification_proof",
  "tax_identification_number",
  "bank_acc_details",
] as const

const SNOOZE_DAYS = 3

type Item = { key: string; label: string; hint: string; href: string; done: boolean; progress?: string }

function docKey(doc: any) {
  return String(doc?.document_type || doc?.name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
}

function snoozeKey(vendorId: string | number) {
  return `hash_profile_checklist_snoozed_until:${vendorId}`
}

export function ProfileCompletion({ vendorId }: { vendorId: string | number | null | undefined }) {
  const api = useApiClient()
  const [items, setItems] = useState<Item[] | null>(null)
  const [open, setOpen] = useState(false)
  const [snoozed, setSnoozed] = useState(true)

  useEffect(() => {
    if (!vendorId) return
    try {
      const until = Number(window.localStorage.getItem(snoozeKey(vendorId)) || 0)
      setSnoozed(until > Date.now())
    } catch {
      setSnoozed(false)
    }
  }, [vendorId])

  useEffect(() => {
    if (!vendorId || snoozed) return
    let cancelled = false
    ;(async () => {
      const [profile, bank] = await Promise.all([
        api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`, { timeoutMs: 10_000, retries: 1, cache: "no-store" }).catch(() => null),
        api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/bank-details`, { timeoutMs: 10_000, retries: 1 }).catch(() => null),
      ])
      if (cancelled || !profile) return
      const uploaded = new Set(
        (Array.isArray(profile.verifiedDocuments) ? profile.verifiedDocuments : [])
          .filter((doc: any) => doc?.documentUrl || ["verified", "unverified", "pending"].includes(String(doc?.status || "").toLowerCase()))
          .map(docKey),
      )
      const docsDone = REQUIRED_DOCUMENTS.filter((key) => uploaded.has(key)).length
      const bankInfo = bank?.bankDetails || null
      const hasBank = Boolean(bankInfo && (bankInfo.fullAccountNumber || bankInfo.accountNumber || bankInfo.upiId))
      const photos = Array.isArray(profile.cafeGallery?.images) ? profile.cafeGallery.images.length : 0
      setItems([
        {
          key: "documents",
          label: "Upload your documents",
          hint: "Business registration, owner ID, GST/PAN and a bank proof. Needed for verification.",
          href: "/account?section=verified-documents",
          done: docsDone === REQUIRED_DOCUMENTS.length,
          progress: `${docsDone}/${REQUIRED_DOCUMENTS.length}`,
        },
        {
          key: "bank",
          label: "Add bank details",
          hint: "So we can send your payouts.",
          href: "/account?section=bank-details",
          done: hasBank,
        },
        {
          key: "photos",
          label: "Add cafe photos",
          hint: "Cafes with photos get more bookings on the Hash app.",
          href: "/account?section=cafe-gallery",
          done: photos > 0,
        },
      ])
    })()
    return () => {
      cancelled = true
    }
  }, [api, vendorId, snoozed])

  const doneCount = useMemo(() => (items || []).filter((item) => item.done).length, [items])
  if (!vendorId || snoozed || !items || doneCount === items.length) return null
  const next = items.find((item) => !item.done)!
  const percent = Math.round((doneCount / items.length) * 100)

  function snooze() {
    try {
      window.localStorage.setItem(snoozeKey(vendorId!), String(Date.now() + SNOOZE_DAYS * 86_400_000))
    } catch {
      // ignore
    }
    setSnoozed(true)
  }

  return (
    <section className="profile-checklist shrink-0" aria-label="Complete your profile">
      <div className="profile-checklist-bar">
        <span className="profile-checklist-icon" aria-hidden="true">
          <ClipboardCheck className="h-4 w-4" />
        </span>
        <div className="profile-checklist-title">
          <strong>Complete your profile</strong>
          <span>
            {doneCount} of {items.length} done
          </span>
        </div>
        <div className="profile-checklist-track" aria-hidden="true">
          <div style={{ width: `${Math.max(6, percent)}%` }} />
        </div>
        <Link href={next.href} className="profile-checklist-next">
          {next.label}
          {next.progress ? <em>{next.progress}</em> : null} →
        </Link>
        <button type="button" className="profile-checklist-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          <span className="sr-only">{open ? "Hide checklist" : "Show checklist"}</span>
        </button>
        <button type="button" className="profile-checklist-toggle" onClick={snooze} title={`Remind me in ${SNOOZE_DAYS} days`}>
          <X className="h-4 w-4" />
          <span className="sr-only">Remind me later</span>
        </button>
      </div>
      {open && (
        <ul className="profile-checklist-items">
          {items.map((item) => (
            <li key={item.key} className={item.done ? "done" : ""}>
              <span className="profile-checklist-dot">{item.done ? <Check className="h-3.5 w-3.5" /> : null}</span>
              <div>
                <strong>
                  {item.label}
                  {item.progress && !item.done ? <em>{item.progress}</em> : null}
                </strong>
                <small>{item.hint}</small>
              </div>
              {item.done ? <span className="profile-checklist-status">Done</span> : <Link href={item.href}>Start →</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
