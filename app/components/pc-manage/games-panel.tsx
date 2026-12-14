"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronDown, Download, Gamepad2, Loader2, Monitor, Plus, RefreshCw, Search, Wrench } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSocket } from "@/app/context/SocketContext"
import { useAccess } from "@/app/context/AccessContext"
import { cafeCall } from "@/lib/cafe-api"
import { cn } from "@/lib/utils"
import {
  STORE_LABELS, ago, formatBytes, gameFilter, pcsNeedingUpdate, roleAtLeast,
  type Game, type GamesResponse, type Pc,
} from "@/lib/pc-manage"
import { usePcFleet } from "./pcs-panel"
import { Empty, Stat, StatusChip, Tone, sendAction } from "./shared"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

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
                    ? <img src={game.image_url} alt="" className="h-12 w-[86px] shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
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
        onClose={() => setInstall(null)} onSent={load} />}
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

/** Install a new game (Steam search or any store id), or add an existing one to the PCs missing it,
 * either by download or by copying from a PC that has it over the cafe LAN. */
function InstallDialog({ vendorId, game, pcs, onClose, onSent }: { vendorId: number; game: Game | null; pcs: Pc[]; onClose: () => void; onSent: () => void }) {
  const [pick, setPick] = useState<CatalogItem | null>(game ? { store: game.store, game_id: game.game_id, name: game.name } : null)
  const [q, setQ] = useState("")
  const [results, setResults] = useState<CatalogItem[]>([])
  const [searching, setSearching] = useState(false)
  const [manual, setManual] = useState({ store: "steam", game_id: "", name: "" })
  const [launcher, setLauncher] = useState("steam")
  const [targets, setTargets] = useState<Set<number>>(new Set(game ? game.missing_on.map(m => m.console_id) : []))
  const [source, setSource] = useState<number | "download">(game?.pcs[0]?.console_id ?? "download")
  const [when, setWhen] = useState<"idle" | "now">("idle")
  const [sending, setSending] = useState(false)

  async function search(store = launcher, query = q) {
    if (store === "steam" && !query.trim()) return
    setSearching(true)
    try { setResults((await cafeCall<{ items: CatalogItem[] }>(`/${vendorId}/pc-games/catalog?store=${store}&q=${encodeURIComponent(query.trim())}`)).items) }
    catch { setResults([]) }
    setSearching(false)
  }
  function pickLauncher(store: string) {
    setLauncher(store); setResults([]); setManual(m => ({ ...m, store }))
    if (store !== "steam") void search(store, "")
  }
  const chosen = pick || (manual.game_id && manual.name ? manual : null)
  const linked = pcs.filter(p => p.linked)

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

  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{game ? `Add ${game.name} to more PCs` : "Install a game"}</DialogTitle>
          <DialogDescription>Store games install through the store app signed in on each PC (the cafe&apos;s account must own the game). Copying over LAN from a PC that already has it saves internet data.</DialogDescription>
        </DialogHeader>
        {!game && !pick && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {["steam", "riot", "epic", "battlenet", "ea_app", "ubisoft", "gog", "xbox", "rockstar"].map(s => (
                <Button key={s} size="sm" variant={launcher === s ? "default" : "outline"} onClick={() => pickLauncher(s)}>{STORE_LABELS[s]}</Button>
              ))}
            </div>
            {launcher !== "steam" && (
              <p className="text-xs text-muted-foreground">The PC opens {STORE_LABELS[launcher]}&apos;s own installer for the game and reports progress. The launcher must be signed in on the PC; if it asks for anything, finish it with Remote control.</p>
            )}
            <div className="flex gap-2">
              <Input placeholder={launcher === "steam" ? "Search Steam, e.g. Counter-Strike 2" : `Filter ${STORE_LABELS[launcher]} games`} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === "Enter" && search()} />
              <Button onClick={() => search()} disabled={searching}>{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}</Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {results.map(r => (
                <button key={r.game_id} type="button" onClick={() => setPick(r)} className="flex items-center gap-2 rounded-lg border p-2 text-left text-sm hover:border-foreground/30">
                  {r.image_url ? <img src={r.image_url} alt="" className="h-8 w-14 rounded object-cover" /> : null}<span className="truncate">{r.name}</span>
                </button>
              ))}
            </div>
            <div className="rounded-lg border p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Or enter the store id</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <select className="h-9 rounded-md border bg-background px-2 text-sm" value={manual.store} onChange={e => setManual(m => ({ ...m, store: e.target.value }))}>
                  {["steam", "epic", "riot", "battlenet", "ea_app", "ubisoft", "gog", "xbox", "rockstar"].map(s => <option key={s} value={s}>{STORE_LABELS[s]}</option>)}
                </select>
                 <Input placeholder={manual.store === "steam" ? "Store id (e.g. 730)" : manual.store === "riot" ? "Product id (e.g. valorant)" : "Launcher's game id"} value={manual.game_id} onChange={e => setManual(m => ({ ...m, game_id: e.target.value.trim() }))} />
                <Input placeholder="Game name" value={manual.name} onChange={e => setManual(m => ({ ...m, name: e.target.value }))} />
              </div>
            </div>
          </div>
        )}
        {chosen && (
          <div className="space-y-4">
            <p className="text-sm"><span className="font-medium">{chosen.name}</span> <span className="text-muted-foreground">({STORE_LABELS[chosen.store] || chosen.store} {chosen.game_id})</span>
              {!game && pick && <Button size="sm" variant="link" onClick={() => setPick(null)}>Change</Button>}</p>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Install on</p>
              <div className="flex flex-wrap gap-2">
                {linked.map(p => {
                  const has = !!game?.pcs.some(x => x.console_id === p.console_id)
                  const on = targets.has(p.console_id)
                  return (
                    <button key={p.console_id} type="button" disabled={has} onClick={() => setTargets(t => { const n = new Set(t); if (n.has(p.console_id)) n.delete(p.console_id); else n.add(p.console_id); return n })}
                      className={cn("rounded-md border px-2.5 py-1 text-sm", on && "border-primary bg-primary/10", has && "cursor-not-allowed opacity-40")}>
                      {p.console_name}{has ? " ✓" : ""}
                    </button>
                  )
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Get it from</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={source === "download" ? "default" : "outline"} onClick={() => setSource("download")}>Download from the store</Button>
                {(game?.pcs || []).map(p => (
                  <Button key={p.console_id} size="sm" variant={source === p.console_id ? "default" : "outline"} onClick={() => setSource(p.console_id)}>Copy from {p.console_name} (LAN)</Button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant={when === "idle" ? "default" : "outline"} onClick={() => setWhen("idle")}>When the PC is free</Button>
              <Button size="sm" variant={when === "now" ? "default" : "outline"} onClick={() => setWhen("now")}>Now</Button>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button disabled={!chosen || !targets.size || sending} onClick={send}>
            {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Install on {targets.size} PC{targets.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
