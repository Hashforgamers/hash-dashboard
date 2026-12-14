"use client"
import { HashLoader } from "@/components/ui/hash-loader";
import { useEffect, useMemo, useRef, useState } from "react"
import { motion } from "framer-motion"
import { BookOpen, Gamepad2, Loader2, Monitor, Plus, SearchX } from "lucide-react"
import { useAccess } from "@/app/context/AccessContext"
import { SectionTabs, SectionTitle } from "@/app/components/section-tabs"
import { GamesPanel } from "@/app/components/pc-manage/games-panel"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DashboardLayout } from "../../(layout)/dashboard-layout"
import {
  NO_FILTERS, PAGE_SIZE, filterGames, genreFacets, paginate, platformFacets, sortGames,
  type Density, type Game, type LibraryFilters, type SortKey,
} from "./library"
import { useGameLibrary } from "./use-game-library"
import { GameCard } from "./game-card"
import { GameFilters } from "./game-filters"
import { GameDetailSheet } from "./game-detail-sheet"
import { AddGameDialog } from "./add-game-dialog"
import { LibraryPagination } from "./library-pagination"
import styles from "./games.module.css"

const DENSITY_KEY = "hash.games.density"

export default function GamesManagementPage() {
  const { vendorGames, platformTypes, names, loading, loadError, addGame, removeFromStation } = useGameLibrary()

  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS)
  const [sort, setSort] = useState<SortKey>("name")
  const [density, setDensity] = useState<Density>("comfortable")
  const [page, setPage] = useState(1)
  const [openGameId, setOpenGameId] = useState<number | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [addFor, setAddFor] = useState<Game | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // One Games area: "Library" is what gamers can book on each station; "Installed on PCs" is what is really
  // installed on the gaming PCs (was PC Kiosk > Games). "Installed on PCs" is the primary view and opens by default
  // for staff who manage PCs; ?view=library opens the Library (?view=pcs still works for old links).
  const { can, activeStaff, selectedCafeId } = useAccess()
  const showPcs = !activeStaff || can("gaming.manage")
  const pcVendorId = selectedCafeId ? Number(selectedCafeId) : null
  const [picked, setPicked] = useState<"library" | "pcs">("pcs")
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "library") setPicked("library")
  }, [])
  const view = showPcs ? picked : "library"
  const changeView = (next: "library" | "pcs") => {
    setPicked(next)
    const url = new URL(window.location.href)
    if (next === "library") url.searchParams.set("view", "library"); else url.searchParams.delete("view")
    window.history.replaceState(window.history.state, "", url.toString())
  }

  useEffect(() => {
    const saved = localStorage.getItem(DENSITY_KEY)
    if (saved === "compact" || saved === "comfortable") setDensity(saved)
  }, [])
  const changeDensity = (next: Density) => { setDensity(next); setPage(1); localStorage.setItem(DENSITY_KEY, next) }
  const changeFilters = (next: LibraryFilters) => { setFilters(next); setPage(1) }
  const changeSort = (next: SortKey) => { setSort(next); setPage(1) }

  const platforms = useMemo(() => platformFacets(vendorGames), [vendorGames])
  const genres = useMemo(() => genreFacets(vendorGames), [vendorGames])
  const visible = useMemo(() => sortGames(filterGames(vendorGames, filters), sort), [vendorGames, filters, sort])
  const perPage = PAGE_SIZE[density]
  const paged = paginate(visible, page, perPage)
  const stationCount = useMemo(() => new Set(vendorGames.flatMap(vg => vg.consoles.map(c => c.id))).size, [vendorGames])
  const installed = useMemo(() => new Map(vendorGames.map(vg => [vg.game.id, new Set(vg.consoles.map(c => c.id))])), [vendorGames])
  const openGame = vendorGames.find(vg => vg.game.id === openGameId) || null

  // A removed last station drops the game from the list; close its sheet.
  useEffect(() => { if (openGameId !== null && !loading && !openGame) setOpenGameId(null) }, [openGameId, openGame, loading])

  const goToPage = (next: number) => {
    setPage(next)
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })
  }
  const openAdd = (game: Game | null) => { setAddFor(game); setAddOpen(true) }

  return (
    <DashboardLayout contentScroll="contained">
      <div className={cn("dashboard-module dashboard-typography dashboard-page-shell h-full", styles.page)}>
        <header className="shrink-0 space-y-4">
          <SectionTitle icon={Gamepad2} tint="primary" title="Games"
            meta={!loading && view === "library" ? <span className={styles.count} aria-label={`${vendorGames.length} games`}>{vendorGames.length}</span> : undefined}
            description={view === "library"
              ? (!loading && vendorGames.length > 0
                  ? `What gamers can pick when they book: ${vendorGames.length} game${vendorGames.length === 1 ? "" : "s"} across ${stationCount} station${stationCount === 1 ? "" : "s"}`
                  : "What gamers can pick when they book, on every station")
              : "What is actually installed on each PC: updates, installs and repairs"}
            actions={view === "library" ? <Button type="button" className="gap-2" onClick={() => openAdd(null)}><Plus className="h-4 w-4" />Add game</Button> : undefined} />
          {showPcs && <SectionTabs label="Games" value={view} onChange={changeView} tabs={[
            { id: "pcs", label: "Installed on PCs", icon: Monitor, hint: "Games installed on each gaming PC, with updates and installs" },
            { id: "library", label: "Library", icon: BookOpen, hint: "Games listed on your stations for booking (PCs and consoles)" },
          ]} />}
        </header>

        <div ref={scrollRef} className={styles.scroller}>
          {view === "pcs" && pcVendorId ? <GamesPanel vendorId={pcVendorId} /> : loading ? (
            <HashLoader className="min-h-[320px]" label="Loading games…" />
          ) : vendorGames.length === 0 ? (
            <EmptyState
              icon={<Gamepad2 className="h-8 w-8" />}
              title={loadError ? "Couldn’t load your games" : "No games yet"}
              body={loadError || "Add games to your stations so players can pick them when they book."}
              action={<Button type="button" className="gap-2" onClick={() => openAdd(null)}><Plus className="h-4 w-4" />Add your first game</Button>}
            />
          ) : (
            <>
              <GameFilters
                filters={filters} onChange={changeFilters} platforms={platforms} genres={genres}
                sort={sort} onSort={changeSort} density={density} onDensity={changeDensity}
                total={vendorGames.length} shown={visible.length}
              />
              {visible.length === 0 ? (
                <EmptyState
                  icon={<SearchX className="h-8 w-8" />}
                  title="No games match"
                  body="Try another search or remove a filter."
                  action={<Button type="button" variant="outline" onClick={() => changeFilters(NO_FILTERS)}>Clear filters</Button>}
                />
              ) : (
                <ul className={cn(styles.grid, density === "compact" && styles.gridCompact)} aria-label="Games">
                  {paged.items.map((vg, index) => (
                    <motion.li key={vg.game.id}
                      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: Math.min(index, 18) * 0.018, ease: "easeOut" }}>
                      <GameCard vg={vg} compact={density === "compact"} onOpen={() => setOpenGameId(vg.game.id)} />
                    </motion.li>
                  ))}
                </ul>
              )}
              <LibraryPagination page={paged.page} pages={paged.pages} total={visible.length} perPage={perPage} onPage={goToPage} />
            </>
          )}
        </div>

        <GameDetailSheet
          vg={openGame}
          names={names}
          onClose={() => setOpenGameId(null)}
          onRemove={c => (openGame ? removeFromStation(openGame.game, c) : Promise.resolve(false))}
          onAddStations={() => { if (openGame) { const game = openGame.game; setOpenGameId(null); openAdd(game) } }}
        />
        <AddGameDialog
          open={addOpen}
          initialGame={addFor}
          onClose={() => setAddOpen(false)}
          platformTypes={platformTypes}
          names={names}
          installed={installed}
          onAdd={addGame}
        />
      </div>
    </DashboardLayout>
  )
}

function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="mx-auto mt-6 flex max-w-md flex-col items-center rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <span className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-muted/50 text-muted-foreground">{icon}</span>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      <div className="mt-5">{action}</div>
    </div>
  )
}
