"use client"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { Check, ChevronDown, Clock, Download, Gamepad2, KeyRound, Loader2, Monitor, MonitorPlay, Plus, RefreshCw, Search, Wrench, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSocket } from "@/app/context/SocketContext"
import { useAccess } from "@/app/context/AccessContext"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import {
  STORE_LABELS, ago, defaultInstallTargets, formatBytes, gameFilter, launcherState, pcsNeedingUpdate, remoteSupport, canControlPcs, canUnlockPcs, roleAtLeast,
  type Game, type GamesResponse, type LauncherReport, type LauncherState, type Pc,
} from "@/lib/pc-manage"
import { usePcFleet } from "./pcs-panel"
import { Empty, Stat, StatusChip, Tone, sendAction } from "./shared"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { launcherMonogram, type LauncherKey } from "@/lib/kiosk-settings"
import type { StartOptions } from "@/lib/pc-remote-control"
import { RemoteConnectDialog, RemoteDesktopView, type RemoteRequest } from "./remote-desktop"
import { originalPhoto, photo } from "@/lib/photo"

const STATE: Record<string, { tone: "ok" | "warn" | "bad" | "busy" | "off"; label: string }> = {
  up_to_date: { tone: "ok", label: "Up to date" }, update_available: { tone: "warn", label: "Update available" },
  updating: { tone: "busy", label: "Updating" }, installing: { tone: "busy", label: "Installing" },
  broken: { tone: "bad", label: "Needs repair" }, unknown: { tone: "off", label: "Unknown" },
}

export function GamesPanel({ vendorId }: { vendorId: number }) {
  const { socket } = useSocket()
  const { activeStaff } = useAccess()
  const role = activeStaff?.role || "staff"
  const canManage = roleAtLeast(role, "manager")
  const fleet = usePcFleet(vendorId)
  const [data, setData] = useState<GamesResponse | null>(null)
  const [error, setError] = useState("")
  const [q, setQ] = useState("")
  const [view, setView] = useState<"all" | "updates" | "partial">("all")
  const [store, setStore] = useState("all")
  const [open, setOpen] = useState<string | null>(null)
  const [install, setInstall] = useState<Game | "new" | null>(null)
  // Signing a PC in to a launcher happens on the PC itself, through Remote control.
  const [connect, setConnect] = useState<RemoteRequest | null>(null)
  const [remote, setRemote] = useState<{ pc: Pc; opts: StartOptions } | null>(null)

  const load = useCallback(async () => {
    try { setData(await cafeCall<GamesResponse>(`/${vendorId}/pc-games`)); setError("") }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load games") }
  }, [vendorId])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!socket) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (timer) return; timer = setTimeout(() => { timer = null; load() }, 1500) }
    socket.on("pc.inventory.updated", soon); socket.on("pc.command.updated", soon)
    return () => { socket.off("pc.inventory.updated", soon); socket.off("pc.command.updated", soon); if (timer) clearTimeout(timer) }
  }, [socket, load])

  const items = useMemo(() => gameFilter(data?.items || [], q, view, store), [data, q, view, store])
  const totals = useMemo(() => {
    const all = data?.items || []
    return { games: all.length, updates: all.reduce((n, g) => n + g.update_count, 0), jobs: all.reduce((n, g) => n + g.jobs.length, 0) }
  }, [data])
  const stores = useMemo(() => [...new Set((data?.items || []).map(g => g.store))], [data])

  if (error && !data) return <Empty icon={Gamepad2} title="Couldn't load games">{error}</Empty>
  if (!data) return <SectionSkeleton variant="list" className="p-6" label="Loading games" />

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Games installed" value={totals.games} icon={Gamepad2} hint={`Across ${data.pcs_reporting} PC${data.pcs_reporting === 1 ? "" : "s"}`} />
        <Stat label="PCs reporting" value={<>{data.pcs_reporting}<span className="text-base font-medium text-muted-foreground"> / {data.pcs_total}</span></>} tone="ok" icon={Monitor} hint="Send their game list" />
        <Stat label="Updates waiting" value={totals.updates} tone={totals.updates ? "warn" : undefined} icon={Download} hint={totals.updates ? "Update when PCs are free" : "All up to date"} />
        <Stat label="Running now" value={totals.jobs} tone={totals.jobs ? "busy" : undefined} icon={Loader2} hint="Installs and updates" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search games" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div role="tablist" aria-label="Filter games" className="flex flex-wrap gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-1">
          {(["all", "updates", "partial"] as const).map(v => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
              className={cn("rounded-lg px-3 py-1 text-[13px] font-medium transition",
                view === v ? "bg-white/[0.09] text-foreground ring-1 ring-white/[0.08]" : "text-muted-foreground hover:text-foreground")}>
              {v === "all" ? "All games" : v === "updates" ? "Needs update" : "Missing on some PCs"}
            </button>
          ))}
        </div>
        <select className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.025] px-2 text-sm" value={store} onChange={e => setStore(e.target.value)}>
          <option value="all">All stores</option>
          {stores.map(s => <option key={s} value={s}>{STORE_LABELS[s] || s}</option>)}
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => sendAction(vendorId, "check_game_updates", "all")}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Check for updates</Button>
          {canManage && totals.updates > 0 && (
            <Button size="sm" variant="outline" onClick={() => sendAction(vendorId, "update_all_games", "all", { when: "idle" })}>
              <Download className="mr-1.5 h-3.5 w-3.5" />Update all when PCs are free
            </Button>
          )}
          {canManage && <Button size="sm" onClick={() => setInstall("new")}><Plus className="mr-1.5 h-3.5 w-3.5" />Install a game</Button>}
        </div>
      </div>

      {!data.pcs_reporting && (
        <Empty icon={Gamepad2} title="No PC has sent its game list yet">PCs with the latest kiosk app send their games automatically. Press Check for updates to ask them now.</Empty>
      )}

      <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--dash-module-surface-bg)]">
        {items.map(game => {
          const key = `${game.store}:${game.game_id}`
          const expanded = open === key
          const updateIds = pcsNeedingUpdate(game)
          return (
            <div key={key}>
              <div className={cn("flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-white/[0.02]", expanded && "bg-white/[0.03]")}>
                <button type="button" onClick={() => setOpen(expanded ? null : key)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  {game.image_url
                    ? <img src={photo(game.image_url, 240)} onError={originalPhoto(game.image_url)} loading="lazy" decoding="async" alt="" className="h-12 w-[86px] shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
                    : <span className="flex h-12 w-[86px] shrink-0 items-center justify-center rounded-lg bg-muted ring-1 ring-white/10"><Gamepad2 className="h-4 w-4 text-muted-foreground" /></span>}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold tracking-tight">{game.name}</span>
                    <span className="block text-xs text-muted-foreground">{STORE_LABELS[game.store] || game.store} · on {game.installed_count} of {data.pcs_reporting} PCs
                      {game.mixed_versions && <span className="text-amber-300"> · different versions</span>}</span>
                    <span className="mt-1.5 block h-1 w-40 overflow-hidden rounded-full bg-white/[0.06]">
                      <span className={cn("block h-full rounded-full", game.installed_count >= data.pcs_reporting ? "bg-emerald-400/80" : "bg-primary/80")}
                        style={{ width: `${Math.round(100 * game.installed_count / Math.max(1, data.pcs_reporting))}%` }} />
                    </span>
                  </span>
                  <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 transition", expanded && "rotate-180")} />
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  {game.jobs.length > 0 && <StatusChip status={game.jobs[0].status} progress={game.jobs[0].progress} />}
                  {game.update_count > 0 && <Tone tone="warn">{game.update_count} need update</Tone>}
                  {canManage && updateIds.length > 0 && (
                    <Button size="sm" onClick={() => sendAction(vendorId, "update_game", updateIds, { store: game.store, game_id: game.game_id, name: game.name, when: "idle" })}>Update</Button>
                  )}
                  {canManage && game.missing_on.length > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setInstall(game)}>Add to {game.missing_on.length} PC{game.missing_on.length === 1 ? "" : "s"}</Button>
                  )}
                </div>
              </div>
              {expanded && <GameRows vendorId={vendorId} game={game} canManage={canManage} isOwner={role === "owner"} />}
            </div>
          )
        })}
        {items.length === 0 && data.pcs_reporting > 0 && <p className="p-6 text-center text-sm text-muted-foreground">No games match.</p>}
      </div>

      {install && <InstallDialog vendorId={vendorId} game={install === "new" ? null : install} pcs={fleet.data?.items || []}
        onClose={() => setInstall(null)} onSent={load} onSignIn={pc => { setInstall(null); setConnect({ pc, mode: "control" }) }} />}
      {connect && <RemoteConnectDialog vendorId={vendorId} request={connect} canControl={canControlPcs(fleet.data?.catalog)} mayUnlock={canUnlockPcs(fleet.data?.catalog)} onClose={() => setConnect(null)}
        onStart={opts => { setRemote({ pc: connect.pc, opts }); setConnect(null) }} />}
      {remote && <RemoteDesktopView pc={remote.pc} opts={remote.opts} onClose={() => { setRemote(null); fleet.load() }} />}
    </div>
  )
}

function GameRows({ vendorId, game, canManage, isOwner }: { vendorId: number; game: Game; canManage: boolean; isOwner: boolean }) {
  const params = { store: game.store, game_id: game.game_id, name: game.name }
  return (
    <div className="bg-muted/20 px-4 pb-3">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2 font-normal">PC</th><th className="font-normal">Version</th><th className="font-normal">State</th><th className="font-normal">Size</th><th className="font-normal">Last played</th><th /></tr></thead>
        <tbody>
          {game.pcs.map(p => (
            <tr key={p.console_id} className="border-t border-border/50">
              <td className="py-2">{p.console_name}</td>
              <td>{p.version || "–"}</td>
              <td><Tone tone={STATE[p.update_state]?.tone || "off"}>{STATE[p.update_state]?.label || p.update_state}</Tone>
                {p.update_size_bytes ? <span className="ml-1 text-xs text-muted-foreground">{formatBytes(p.update_size_bytes)}</span> : null}</td>
              <td>{formatBytes(p.size_bytes)}</td>
              <td className="text-muted-foreground">{p.last_played_at ? ago(p.last_played_at) : "–"}</td>
              <td className="text-right">
                {canManage && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => sendAction(vendorId, "verify_game", [p.console_id], params)}><Wrench className="mr-1 h-3 w-3" />Repair</Button>
                    {isOwner && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-400"
                      onClick={() => { if (window.confirm(`Uninstall ${game.name} from ${p.console_name}?`)) sendAction(vendorId, "uninstall_game", [p.console_id], params) }}>Uninstall</Button>}
                  </div>
                )}
              </td>
            </tr>
          ))}
          {game.missing_on.map(m => (
            <tr key={`m${m.console_id}`} className="border-t border-border/50 text-muted-foreground"><td className="py-2">{m.console_name}</td><td colSpan={5}>Not installed</td></tr>
          ))}
        </tbody>
      </table>
      {game.jobs.length > 0 && (
        <div className="mt-2 space-y-1 text-xs">
          {game.jobs.map(j => <div key={j.command_id} className="flex justify-between"><span>{j.label} on {j.console_name} · {j.requested_by}</span><StatusChip status={j.status} progress={j.progress} /></div>)}
        </div>
      )}
    </div>
  )
}

type CatalogItem = { store: string; game_id: string; name: string; image_url?: string | null }
type KioskPcsResponse = { items: { console_id: number; summary: null | { launchers?: LauncherReport[] } }[] }

const SHORT_STORE: Record<string, string> = { epic: "Epic", xbox: "Xbox" }
const INSTALL_STORES = ["steam", "riot", "epic", "battlenet", "ea_app", "ubisoft", "gog", "xbox", "rockstar"] as const

function LauncherMark({ store, size = "md" }: { store: string; size?: "sm" | "md" }) {
  const m = launcherMonogram(store as LauncherKey)
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg font-bold text-white ring-1 ring-white/15", size === "sm" ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs")}
      style={{ backgroundColor: m.color }} aria-hidden>{m.text}</span>
  )
}

function StepLabel({ n, title, hint, done }: { n: number; title: string; hint?: ReactNode; done?: boolean }) {
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ring-1",
        done ? "bg-emerald-500/15 text-emerald-400 ring-emerald-400/30" : "bg-white/[0.06] text-foreground ring-white/10")}>
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {hint && <span className="ml-auto text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

const SIGN_IN: Record<LauncherState, { tone: "ok" | "warn" | "bad" | "off"; label: string }> = {
  signed_in: { tone: "ok", label: "Signed in" }, signed_out: { tone: "warn", label: "Not signed in" },
  not_installed: { tone: "bad", label: "Launcher not installed" }, unknown: { tone: "off", label: "Sign-in not reported" },
}

/** Install a new game (store search or a launcher's game id), or add an existing one to the PCs missing it,
 * either by download or by copying from a PC that has it over the cafe LAN. Store installs run through the
 * launcher on each gaming PC, so each PC shows whether that launcher is signed in, with a Remote control sign-in. */
function InstallDialog({ vendorId, game, pcs, onClose, onSent, onSignIn }: {
  vendorId: number; game: Game | null; pcs: Pc[]; onClose: () => void; onSent: () => void; onSignIn: (pc: Pc) => void
}) {
  const [launcher, setLauncher] = useState<string>(game?.store || "steam")
  const [pick, setPick] = useState<CatalogItem | null>(game ? { store: game.store, game_id: game.game_id, name: game.name, image_url: game.image_url } : null)
  const [q, setQ] = useState("")
  const [results, setResults] = useState<CatalogItem[]>([])
  const [elsewhere, setElsewhere] = useState<CatalogItem[]>([])
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [manual, setManual] = useState({ game_id: "", name: "" })
  const [targets, setTargets] = useState<Set<number>>(new Set())
  const [touched, setTouched] = useState(false)
  const [source, setSource] = useState<number | "download">(game?.pcs[0]?.console_id ?? "download")
  const [when, setWhen] = useState<"idle" | "now">("idle")
  const [sending, setSending] = useState(false)
  const [launchers, setLaunchers] = useState<Record<number, LauncherReport[] | undefined>>({})

  useEffect(() => {
    let live = true
    cafeCall<KioskPcsResponse>(`/${vendorId}/kiosk-pcs`)
      .then(r => { if (live) setLaunchers(Object.fromEntries(r.items.map(i => [i.console_id, i.summary?.launchers]))) })
      .catch(() => {})
    return () => { live = false }
  }, [vendorId])

  const search = useCallback(async (store: string, query: string) => {
    setElsewhere([])
    if (store === "steam" && !query.trim()) { setResults([]); setSearched(false); return }
    setSearching(true)
    try {
      const r = await cafeCall<{ items: CatalogItem[]; elsewhere?: CatalogItem[] }>(`/${vendorId}/pc-games/catalog?store=${store}&q=${encodeURIComponent(query.trim())}`)
      setResults(r.items); setElsewhere(r.elsewhere || [])
    }
    catch { setResults([]) }
    setSearching(false); setSearched(true)
  }, [vendorId])
  // Search as you type; other launchers list their popular games straight away, then search the store.
  useEffect(() => {
    if (game) return
    const t = setTimeout(() => { void search(launcher, q) }, q.trim() ? 350 : 0)
    return () => clearTimeout(t)
  }, [game, launcher, q, search])

  const chosen = pick || (manualOpen && manual.game_id && manual.name ? { store: launcher, ...manual } : null)
  const store = chosen?.store || launcher
  const linked = pcs.filter(p => p.linked)
  const have = useMemo(() => new Set(game?.pcs.map(x => x.console_id) || []), [game])
  // Until staff pick PCs themselves, tick every PC that can take it (signed in, or not reported).
  useEffect(() => {
    if (!touched) setTargets(new Set(defaultInstallTargets(linked, store, launchers, [...have])))
  }, [touched, store, launchers, have, linked.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const signedIn = linked.filter(p => launcherState(launchers[p.console_id], store) === "signed_in").length
  const needSignIn = linked.filter(p => !have.has(p.console_id) && launcherState(launchers[p.console_id], store) === "signed_out")

  function pickLauncher(next: string, keepQuery = false) { setLauncher(next); setPick(null); if (!keepQuery) setQ(""); setResults([]); setElsewhere([]); setSearched(false); setManual({ game_id: "", name: "" }) }
  function toggle(id: number) { setTouched(true); setTargets(t => { const n = new Set(t); if (n.has(id)) n.delete(id); else n.add(id); return n }) }

  async function send() {
    if (!chosen || !targets.size) return
    setSending(true)
    const base = { store: chosen.store, game_id: chosen.game_id, name: chosen.name, when }
    const ids = [...targets]
    const ok = source === "download"
      ? await sendAction(vendorId, "install_game", ids, base)
      : await sendAction(vendorId, "copy_game_lan", ids.filter(i => i !== source), { ...base, source_console_id: source })
    setSending(false)
    if (ok) { onSent(); onClose() }
  }

  const label = STORE_LABELS[store] || store
  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-white/[0.06] px-6 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Download className="h-5 w-5" /></span>
            <div className="min-w-0">
              <DialogTitle className="text-lg">{game ? `Add ${game.name} to more PCs` : "Install a game"}</DialogTitle>
              <DialogDescription className="text-xs">
                Installs run on the gaming PCs, through each PC&apos;s own launcher signed in with your cafe&apos;s account. The admin PC doesn&apos;t need any launcher.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* 1. Game */}
          <section>
            <StepLabel n={1} title={game ? "Game" : "Choose the game"} done={!!chosen} />
            {game || pick ? (
              <div className="flex items-center gap-3 rounded-xl border border-primary/50 bg-primary/[0.06] p-2.5">
                {chosen?.image_url ? <img src={chosen.image_url} alt="" className="h-12 w-[86px] rounded-lg object-cover ring-1 ring-white/10" />
                  : <span className="grid h-12 w-[86px] place-items-center rounded-lg bg-white/[0.04] ring-1 ring-white/10"><LauncherMark store={store} /></span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{chosen?.name}</p>
                  <p className="text-xs text-muted-foreground">{label} · id {chosen?.game_id}</p>
                </div>
                {!game && <Button size="sm" variant="ghost" onClick={() => setPick(null)}>Change</Button>}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {INSTALL_STORES.map(s => {
                    const on = launcher === s
                    const n = linked.filter(p => launcherState(launchers[p.console_id], s) === "signed_in").length
                    return (
                      <button key={s} type="button" onClick={() => pickLauncher(s)} aria-pressed={on}
                        className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition",
                          on ? "border-primary/60 bg-primary/[0.08] ring-1 ring-primary/40" : "border-white/[0.07] bg-white/[0.02] hover:border-white/20")}>
                        <LauncherMark store={s} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{SHORT_STORE[s] || STORE_LABELS[s]}</span>
                          <span className="block text-[10px] text-muted-foreground">{Object.keys(launchers).length ? `${n} signed in` : " "}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="h-10 pl-9" autoFocus placeholder={launcher === "steam" ? "Search Steam, e.g. Counter-Strike 2" : `Search ${label} games`}
                    value={q} onChange={e => setQ(e.target.value)} />
                  {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                </div>
                {results.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {results.map(r => (
                      <button key={`${r.store}:${r.game_id}`} type="button" onClick={() => setPick(r)}
                        className="group flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-2 text-left transition hover:border-primary/50 hover:bg-primary/[0.05]">
                        {r.image_url ? <img src={photo(r.image_url, 240)} onError={originalPhoto(r.image_url)} loading="lazy" decoding="async" alt="" className="h-11 w-[78px] shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
                          : <span className="grid h-11 w-[78px] shrink-0 place-items-center rounded-lg bg-white/[0.04] ring-1 ring-white/10"><LauncherMark store={r.store} size="sm" /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{r.name}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">{STORE_LABELS[r.store] || r.store} · {r.game_id}</span>
                        </span>
                        <span className="mr-1 text-xs font-medium text-primary opacity-0 transition group-hover:opacity-100">Select</span>
                      </button>
                    ))}
                  </div>
                ) : searched && !searching ? (
                  <div className="rounded-xl border border-dashed border-white/[0.08] px-4 py-5 text-center text-sm text-muted-foreground">
                    <p>No {label} games match &ldquo;{q.trim()}&rdquo;.{elsewhere.length ? "" : " Try another name, or enter its id below."}</p>
                    {elsewhere.length > 0 && (
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        {elsewhere.map(e => (
                          <button key={`${e.store}:${e.game_id}`} type="button"
                            onClick={() => { pickLauncher(e.store, true); setPick(e) }}
                            className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/[0.08] px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-primary/[0.15]">
                            <LauncherMark store={e.store} size="sm" />{e.name} is on {SHORT_STORE[e.store] || STORE_LABELS[e.store] || e.store}<span className="text-primary">Use it</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
                <div className="rounded-xl border border-white/[0.06]">
                  <button type="button" onClick={() => setManualOpen(o => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs text-muted-foreground hover:text-foreground">
                    <ChevronDown className={cn("h-3.5 w-3.5 transition", manualOpen && "rotate-180")} />Can&apos;t find it? Enter {label}&apos;s game id
                  </button>
                  {manualOpen && (
                    <div className="grid gap-2 border-t border-white/[0.06] p-3 sm:grid-cols-2">
                      <Input placeholder={launcher === "steam" ? "Steam app id, e.g. 730" : launcher === "riot" ? "Product id, e.g. valorant" : "Launcher's game id"}
                        value={manual.game_id} onChange={e => setManual(m => ({ ...m, game_id: e.target.value.trim() }))} />
                      <Input placeholder="Game name, as staff will see it" value={manual.name} onChange={e => setManual(m => ({ ...m, name: e.target.value }))} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 2. PCs */}
          <section>
            <StepLabel n={2} title="Install on" done={targets.size > 0}
              hint={<>{signedIn} of {linked.length} PCs signed in to {label}
                <button type="button" className="ml-3 font-medium text-primary hover:underline" onClick={() => { setTouched(true); setTargets(new Set(linked.filter(p => !have.has(p.console_id)).map(p => p.console_id))) }}>All</button>
                <button type="button" className="ml-2 font-medium text-muted-foreground hover:text-foreground" onClick={() => { setTouched(true); setTargets(new Set()) }}>None</button></>} />
            {needSignIn.length > 0 && (
              <div className="mb-2.5 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3 py-2.5 text-xs text-amber-100">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{needSignIn.length} PC{needSignIn.length === 1 ? " isn't" : "s aren't"} signed in to {label}. Press <b>Sign in</b> to open the PC with Remote control and sign in once with your cafe&apos;s {label} account; the PC remembers it.</span>
              </div>
            )}
            <div className="divide-y divide-white/[0.05] overflow-hidden rounded-xl border border-white/[0.07]">
              {linked.length === 0 && <p className="px-4 py-5 text-center text-sm text-muted-foreground">No PC has the kiosk app linked yet.</p>}
              {linked.map(p => {
                const already = have.has(p.console_id)
                const on = targets.has(p.console_id)
                const st = launcherState(launchers[p.console_id], store)
                const sign = SIGN_IN[st]
                const rc = remoteSupport(p)
                return (
                  <div key={p.console_id} className={cn("flex items-center gap-3 px-3 py-2.5 transition", on && "bg-primary/[0.05]", already && "opacity-60")}>
                    <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={on} disabled={already} onChange={() => toggle(p.console_id)} aria-label={`Install on ${p.console_name}`} />
                    <button type="button" disabled={already} onClick={() => toggle(p.console_id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", p.online ? (p.busy ? "bg-primary" : "bg-emerald-400") : "bg-zinc-500")} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{p.console_name}</span>
                        <span className="block text-[11px] text-muted-foreground">{already ? "Already has it" : !p.online ? "Offline · installs when it's back" : p.busy ? "In session · installs when free" : "Free"}</span>
                      </span>
                    </button>
                    {!already && <Tone tone={sign.tone}>{sign.label}</Tone>}
                    {!already && (st === "signed_out" || st === "not_installed") && (
                      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!rc.control} title={rc.control ? `Open ${p.console_name} with Remote control` : "PC offline or needs the latest kiosk app"}
                        onClick={() => onSignIn(p)}><MonitorPlay className="mr-1 h-3.5 w-3.5" />{st === "signed_out" ? "Sign in" : "Set up"}</Button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          {/* 3. How */}
          <section className="grid gap-5 sm:grid-cols-2">
            <div>
              <StepLabel n={3} title="Get it from" />
              <div className="flex flex-wrap gap-1.5">
                <Seg on={source === "download"} onClick={() => setSource("download")}><Download className="mr-1.5 h-3.5 w-3.5" />Download from {label}</Seg>
                {(game?.pcs || []).map(p => (
                  <Seg key={p.console_id} on={source === p.console_id} onClick={() => setSource(p.console_id)}>Copy from {p.console_name} (LAN)</Seg>
                ))}
              </div>
              {(game?.pcs.length || 0) > 0 && <p className="mt-1.5 text-[11px] text-muted-foreground">Copying from a PC on your network saves internet data.</p>}
            </div>
            <div>
              <StepLabel n={4} title="When" />
              <div className="flex flex-wrap gap-1.5">
                <Seg on={when === "idle"} onClick={() => setWhen("idle")}><Clock className="mr-1.5 h-3.5 w-3.5" />When the PC is free</Seg>
                <Seg on={when === "now"} onClick={() => setWhen("now")}><Zap className="mr-1.5 h-3.5 w-3.5" />Now</Seg>
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">{when === "idle" ? "Waits until no gamer is playing, so nobody lags." : "Starts now, even during a session."}</p>
            </div>
          </section>
        </div>

        <DialogFooter className="flex-row items-center gap-3 border-t border-white/[0.06] bg-black/20 px-6 py-3.5 sm:justify-between">
          <p className="min-w-0 truncate text-xs text-muted-foreground">
            {chosen ? <><span className="font-medium text-foreground">{chosen.name}</span> · {label} · {targets.size} PC{targets.size === 1 ? "" : "s"} · {when === "idle" ? "when free" : "now"}</> : "Choose a game to install"}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button disabled={!chosen || !targets.size || sending} onClick={send}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {!chosen ? "Install" : `Install on ${targets.size} PC${targets.size === 1 ? "" : "s"}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Seg({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn("inline-flex items-center rounded-lg border px-3 py-1.5 text-[13px] font-medium transition",
        on ? "border-primary/60 bg-primary/[0.1] text-foreground" : "border-white/[0.08] text-muted-foreground hover:text-foreground")}>{children}</button>
  )
}
