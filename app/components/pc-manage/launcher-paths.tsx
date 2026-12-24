"use client"
import { useState } from "react"
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  launcherFinds, launcherMonogram, launcherPathError, pcsWithoutLauncherPaths,
  type CustomLauncher, type KioskSettings, type KioskSettingsResponse, type LauncherKey, type PcHealth,
} from "@/lib/kiosk-settings"

function names(list: string[]) {
  return list.length > 4 ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more` : list.join(", ")
}

function Found({ pcs, launcherKey }: { pcs: PcHealth[]; launcherKey?: string }) {
  const { found, missing } = launcherKey ? launcherFinds(pcs, launcherKey) : { found: [], missing: [] }
  if (missing.length) return <p className="flex items-start gap-1 text-xs text-amber-300"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Not found on {names(missing)}</p>
  if (found.length) return <p className="flex items-center gap-1 text-xs text-emerald-400"><CheckCircle2 className="h-3 w-3 shrink-0" />Found on {found.length} {found.length === 1 ? "PC" : "PCs"}</p>
  return <p className="text-xs text-muted-foreground">No PC has reported it yet</p>
}

function PathInput({ label, value, exe, disabled, onChange }: { label: string; value: string; exe?: string | null; disabled: boolean; onChange: (v: string) => void }) {
  const error = launcherPathError(value, exe)
  return (
    <div className="w-full">
      <Input value={value} disabled={disabled} spellCheck={false} aria-label={`${label} path`} aria-invalid={!!error} className="h-9 font-mono text-xs"
        placeholder={exe ? `Automatic, or C:\\…\\${exe}` : "C:\\…\\Launcher.exe"} onChange={e => onChange(e.target.value)} />
      {error && <p role="alert" className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  )
}

/** Where each allowed launcher is on the PCs, and launchers the cafe adds itself. */
export function LauncherPaths({ launchers, catalog, pcs, locked, isOwner, onPaths, onCustom }: {
  launchers: KioskSettings["launchers"]; catalog: KioskSettingsResponse["launcher_catalog"]; pcs: PcHealth[]; locked: boolean; isOwner: boolean
  onPaths: (paths: Partial<Record<LauncherKey, string>>) => void; onCustom: (custom: CustomLauncher[]) => void
}) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const paths = launchers.paths ?? {}
  const custom = launchers.custom ?? []
  const old = pcsWithoutLauncherPaths(pcs)
  const customLocked = locked || !isOwner

  function setPath(key: LauncherKey, value: string) {
    const next = { ...paths }
    if (value) next[key] = value; else delete next[key]
    onPaths(next)
  }
  const setCustom = (index: number, change: Partial<CustomLauncher>) => onCustom(custom.map((c, i) => (i === index ? { ...c, ...change } : c)))

  return (
    <div className="py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Where launchers are on the PCs</p>
      <p className="mt-1 text-xs text-muted-foreground">
        The kiosk finds launchers by itself. Set a path only if one isn&apos;t found. On the PC, right-click the launcher&apos;s shortcut, open Properties and copy Target. If it is under C:\Users\name\AppData\Local, write %LOCALAPPDATA% for that part, so it works for every Windows user.
      </p>
      {old.length > 0 && (
        <p className="mt-2 flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Paths and added launchers need a newer kiosk app. You can save them now; they start working after the update on {names(old)}.</span>
        </p>
      )}
      <ul className="mt-2 divide-y divide-border">
        {catalog.filter(l => l.exe && (launchers.allowed.includes(l.key) || paths[l.key])).map(l => {
          const mono = launcherMonogram(l.key)
          const show = open.has(l.key) || !!paths[l.key] || launcherFinds(pcs, l.key).missing.length > 0
          return (
            <li key={l.key} className="grid items-center gap-2 py-3 sm:grid-cols-[14rem_1fr]">
              <div className="flex min-w-0 items-start gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white" style={{ background: mono.color }}>{mono.text}</span>
                <div className="min-w-0"><p className="text-sm font-medium">{l.label}</p><Found pcs={pcs} launcherKey={l.key} /></div>
              </div>
              {show
                ? <PathInput label={l.label} value={paths[l.key] ?? ""} exe={l.exe} disabled={locked} onChange={v => setPath(l.key, v)} />
                : <Button size="sm" variant="ghost" className="h-7 justify-self-start px-2 text-xs sm:justify-self-end" disabled={locked} onClick={() => setOpen(new Set([...open, l.key]))}>Set path</Button>}
            </li>
          )
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your own launchers</p>
          <p className="mt-1 text-xs text-muted-foreground">Any launcher not listed above. {isOwner ? "Gamers can open it in their session on every PC that has it." : "Only the owner can change these."}</p>
        </div>
        <Button size="sm" variant="outline" disabled={customLocked || custom.length >= 10} onClick={() => onCustom([...custom, { name: "", path: "" }])}><Plus className="mr-1 h-3.5 w-3.5" />Add launcher</Button>
      </div>
      <ul className="divide-y divide-border">
        {custom.map((c, i) => (
          <li key={c.key ?? `new-${i}`} className="grid items-start gap-2 py-3 sm:grid-cols-[14rem_1fr_auto]">
            <div className="space-y-1">
              <Input value={c.name} maxLength={40} disabled={customLocked} placeholder="Launcher name" aria-label="Launcher name" className="h-9" onChange={e => setCustom(i, { name: e.target.value })} />
              {c.key && <Found pcs={pcs} launcherKey={c.key} />}
            </div>
            <PathInput label={c.name || "New launcher"} value={c.path} disabled={customLocked} onChange={path => setCustom(i, { path })} />
            <Button size="sm" variant="ghost" className="h-9 px-2" disabled={customLocked} aria-label={`Remove ${c.name || "launcher"}`} onClick={() => onCustom(custom.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
