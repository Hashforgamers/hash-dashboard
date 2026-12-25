"use client"
import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, Loader2, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import {
  CLEANUP_LABELS, CONFIRM_ACTIONS, HELPER_ACTIONS, actionTargets, helperDown, roleAtLeast,
  type ActionCatalog, type ActionInfo, type Pc,
} from "@/lib/pc-manage"
import { LAUNCHER_LABELS } from "@/lib/kiosk-settings"
import { cafeUpload } from "@/lib/cafe-api"
import { toast } from "sonner"
import { HelperWarning, sendAction } from "./shared"
import { WallpaperPicker, type WallpaperChoice } from "./wallpaper-picker"

const HIDDEN = new Set(["screen_watch", "rename_pc", "install_game", "update_game", "copy_game_lan", "verify_game", "uninstall_game"])
const DURING: Record<string, string> = {
  allow: "Safe while a gamer plays.",
  idle: "If a gamer is playing, the PC waits and runs it when the session ends.",
  refuse: "Interrupts the gamer: PCs in a session are skipped unless a manager or owner overrides.",
}

/** Pick an action for the selected PCs, fill its options, see who will get it, send. */
export function ActionDialog({ open, onOpenChange, vendorId, catalog, pcs, preset, onSent }: {
  open: boolean; onOpenChange: (v: boolean) => void; vendorId: number; catalog: ActionCatalog; pcs: Pc[]
  preset?: { action: string; params?: Record<string, unknown> } | null; onSent?: () => void
}) {
  const [key, setKey] = useState<string>("")
  const [params, setParams] = useState<Record<string, unknown>>({})
  const [wallpaper, setWallpaper] = useState<WallpaperChoice>(null)
  const [force, setForce] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    setKey(preset?.action || ""); setParams(preset?.params || {}); setWallpaper(null); setForce(false); setConfirm(false)
  }, [open, preset])

  const action: ActionInfo | undefined = catalog.actions.find(a => a.key === key)
  const targets = useMemo(() => action ? actionTargets(action, pcs) : null, [action, pcs])
  const canForce = roleAtLeast(catalog.role, "manager")
  const recipients = targets ? targets.ok.length + (force ? targets.busy.length : 0) : 0
  const needsConfirm = !!action && CONFIRM_ACTIONS.has(action.key)

  useEffect(() => {
    if (key === "cleanup_disk" && !params.targets) setParams({ targets: catalog.default_cleanup })
    if (key === "show_message" && !params.seconds) setParams(p => ({ ...p, seconds: 15 }))
    if (key === "set_volume" && params.percent == null) setParams({ percent: 50 })
    if (key === "restart_launcher" && !params.launcher) setParams({ launcher: "steam" })
    if (key === "windows_update" && !params.mode) setParams({ mode: "check" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const valid = !!action && action.allowed && recipients > 0 && (
    key !== "show_message" || (typeof params.text === "string" && params.text.trim().length > 0)) && (
    key !== "set_wallpaper" || !!wallpaper) && (
    key !== "kill_process" || /^[\w .()-]{1,64}\.exe$/i.test(String(params.process || "").trim())) && (
    key !== "cleanup_disk" || (Array.isArray(params.targets) && params.targets.length > 0)) && (
    !needsConfirm || confirm)

  async function send() {
    if (!action || !targets) return
    setSending(true)
    const ids = [...targets.ok, ...(force ? targets.busy : [])].map(p => p.console_id)
    let clean = { ...params }
    if (key === "kill_process") clean.process = String(params.process || "").trim()
    if (key === "set_wallpaper" && wallpaper) {
      if ("reset" in wallpaper) clean = { reset: true }
      else {
        const form = new FormData()
        form.append("image", wallpaper.file)
        try { clean = { image_url: (await cafeUpload<{ image_url: string }>(`/${vendorId}/pc-wallpapers`, form)).image_url } }
        catch (e) { toast.error(e instanceof Error ? e.message : "Could not upload the image"); setSending(false); return }
      }
    }
    const result = await sendAction(vendorId, action.key, ids, clean, force && targets.busy.length > 0)
    setSending(false)
    if (result) { onSent?.(); onOpenChange(false) }
  }

  const groups = catalog.groups.map(g => ({ ...g, actions: catalog.actions.filter(a => a.group === g.key && !HIDDEN.has(a.key)) }))
    .filter(g => g.actions.length)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{action ? action.label : "Choose an action"}</DialogTitle>
          <DialogDescription>
            {pcs.length === 1 ? pcs[0].console_name : `${pcs.length} PCs selected`}. Every action is logged with your name.
          </DialogDescription>
        </DialogHeader>

        {!action && (
          <div className="space-y-4">
            {groups.map(g => (
              <div key={g.key}>
                <p className="pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {g.actions.map(a => (
                    <button key={a.key} type="button" disabled={!a.allowed} onClick={() => setKey(a.key)}
                      className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition hover:border-foreground/30",
                        !a.allowed && "cursor-not-allowed opacity-50")}>
                      <span>{a.label}</span>
                      {!a.allowed && <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="h-3 w-3" />{a.key === "unlock_pc" ? "Team Access" : a.min_role}</span>}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {action && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{DURING[action.during_session]}</p>

            {key === "show_message" && (
              <div className="space-y-2">
                <Input autoFocus maxLength={200} placeholder="e.g. Your session ends in 10 minutes" value={String(params.text || "")}
                  onChange={e => setParams(p => ({ ...p, text: e.target.value }))} />
                <label className="flex items-center gap-2 text-sm">Show for
                  <Input type="number" className="h-8 w-20" min={5} max={120} value={Number(params.seconds || 15)}
                    onChange={e => setParams(p => ({ ...p, seconds: Math.max(5, Math.min(120, Number(e.target.value) || 15)) }))} /> seconds
                </label>
              </div>
            )}
            {key === "set_wallpaper" && <WallpaperPicker value={wallpaper} onChange={setWallpaper} />}
            {key === "set_volume" && (
              <label className="flex items-center gap-3 text-sm">
                <input type="range" min={0} max={100} value={Number(params.percent ?? 50)} className="w-56"
                  onChange={e => setParams({ percent: Number(e.target.value) })} />
                <span className="w-10 tabular-nums">{Number(params.percent ?? 50)}%</span>
              </label>
            )}
            {key === "kill_process" && (
              <div className="space-y-1">
                <Input autoFocus placeholder="program.exe" value={String(params.process || "")}
                  onChange={e => setParams({ process: e.target.value })} list="pc-running-programs" />
                <datalist id="pc-running-programs">
                  {[...new Set(pcs.flatMap(p => p.summary?.running || []))].map(name => <option key={name} value={name} />)}
                </datalist>
                <p className="text-xs text-muted-foreground">The kiosk never closes Windows, its own app or anti-cheat services.</p>
              </div>
            )}
            {key === "cleanup_disk" && (
              <div className="grid gap-2 sm:grid-cols-2">
                {catalog.cleanup_targets.map(t => {
                  const on = (params.targets as string[] | undefined || []).includes(t)
                  return (
                    <label key={t} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", on && "border-primary/60 bg-primary/5")}>
                      <input type="checkbox" className="mt-0.5" checked={on} onChange={() => setParams(p => {
                        const list = new Set((p.targets as string[] | undefined) || [])
                        if (list.has(t)) list.delete(t); else list.add(t)
                        return { targets: catalog.cleanup_targets.filter(x => list.has(x)) }
                      })} />
                      <span><span className="font-medium">{CLEANUP_LABELS[t]?.label || t}</span>
                        {CLEANUP_LABELS[t]?.hint && <span className="block text-xs text-muted-foreground">{CLEANUP_LABELS[t].hint}</span>}</span>
                    </label>
                  )
                })}
              </div>
            )}
            {key === "restart_launcher" && (
              <div className="flex flex-wrap gap-2">
                {catalog.launchers.map(l => (
                  <Button key={l} type="button" size="sm" variant={params.launcher === l ? "default" : "outline"} onClick={() => setParams({ launcher: l })}>
                    {LAUNCHER_LABELS[l] || l}
                  </Button>
                ))}
              </div>
            )}
            {key === "windows_update" && (
              <div className="flex gap-2">
                {(["check", "install"] as const).map(m => (
                  <Button key={m} type="button" size="sm" variant={params.mode === m ? "default" : "outline"} onClick={() => setParams({ mode: m })}>
                    {m === "check" ? "Only check" : "Install and restart when idle"}
                  </Button>
                ))}
              </div>
            )}
            {key === "update_all_games" && (
              <div className="flex gap-2">
                {(["idle", "now"] as const).map(w => (
                  <Button key={w} type="button" size="sm" variant={(params.when || "idle") === w ? "default" : "outline"} onClick={() => setParams({ when: w })}>
                    {w === "idle" ? "When the PC is free" : "Now (may slow a running game)"}
                  </Button>
                ))}
              </div>
            )}

            {targets && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p><span className="font-medium">{targets.ok.length}</span> PC{targets.ok.length === 1 ? "" : "s"} will get it
                  {targets.ok.length > 0 && targets.ok.length <= 8 && <span className="text-muted-foreground">: {targets.ok.map(p => p.console_name).join(", ")}</span>}</p>
                {targets.busy.length > 0 && (
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <p className="text-amber-300"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                      {targets.busy.length} in a session: {targets.busy.map(p => p.console_name).join(", ")}</p>
                    {canForce && (
                      <label className="flex shrink-0 items-center gap-2 text-xs">Include them anyway
                        <Switch checked={force} onCheckedChange={setForce} aria-label="Include PCs in a session" />
                      </label>
                    )}
                  </div>
                )}
                {targets.unavailable.length > 0 && (
                  <p className="mt-2 text-muted-foreground">Skipped: {targets.unavailable.map(u => `${u.pc.console_name} (${u.reason})`).join(", ")}</p>
                )}
              </div>
            )}

            {targets && HELPER_ACTIONS.has(action.key) && action.key !== "sync_time" && (
              <HelperWarning vendorId={vendorId} pcs={[...targets.ok, ...(force ? targets.busy : [])].filter(helperDown)} />
            )}

            {needsConfirm && recipients > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} />
                Yes, {action.label.toLowerCase()} on {recipients} PC{recipients === 1 ? "" : "s"}
              </label>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {action && !preset && <Button variant="ghost" onClick={() => { setKey(""); setParams({}); setWallpaper(null) }}>Back</Button>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {action && (
            <Button disabled={!valid || sending} onClick={send}>
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {action.label} {recipients > 0 ? `(${recipients})` : ""}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
