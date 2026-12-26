'use client';
import { HashLoader } from "@/components/ui/hash-loader";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/app/components/page-header";
import { SmartInsights } from "@/app/components/smart-insights";
import { Button } from "@/components/ui/button";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus, Search, Trophy,
  ChevronLeft, ChevronRight, RefreshCw,
} from 'lucide-react';
import { useEventsToken } from '@/hooks/useEventsToken';
import { cafeIdFromToken } from "@/lib/cafe-id"
import { listEvents, EventItem, EventStatus, withEffectiveEventStatus } from '@/lib/event-api';
import { DashboardLayout } from '@/app/(layout)/dashboard-layout';
import { useModuleCache } from '@/app/hooks/useModuleCache';
import { useDashboardData } from '@/app/context/DashboardDataContext';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABEL, STATUS_TONE, gameLabel, rupees } from '@/lib/tournament-setup';
import { originalPhoto, photo } from "@/lib/photo"

const PER_PAGE = 10;

// Live first, then what comes next, drafts and the past.
const ORDER: EventStatus[] = ['ongoing', 'published', 'draft', 'completed', 'canceled'];

export default function TournamentsPage() {
  const router = useRouter();
  const [vendorId, setVendorId] = useState<number | null>(null)
  const { vendorId: cachedVendorId } = useDashboardData();
  const { token, loading: tokenLoading, error: tokenError, refresh } = useEventsToken(vendorId);

  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page,         setPage]         = useState(1);

  useEffect(() => {
    if (cachedVendorId) {
      setVendorId(cachedVendorId);
      return;
    }
    const token = localStorage.getItem("jwtToken")
    if (token) {
      try {
        setVendorId(cafeIdFromToken(token))
      } catch (error) {
        console.error('❌ Error decoding JWT token:', error)
      }
    }
  }, [cachedVendorId])

  const cacheKey = vendorId ? `tournaments:${vendorId}:${statusFilter || "all"}` : "tournaments:0";
  const versionKey = vendorId ? `tournaments:${vendorId}` : "tournaments:0";
  const { data: cachedEvents, loading: loadingData, error: loadError, refresh: refreshEventsCache } = useModuleCache<EventItem[]>(
    cacheKey,
    async () => {
      if (!token) return [];
      const data = await listEvents(token, statusFilter || undefined);
      return data.map(withEffectiveEventStatus);
    },
    120000,
    versionKey,
    Boolean(token && vendorId)
  );

  // Cache updates render the list; they must never trigger another forced fetch.
  const events = (cachedEvents || []).map(withEffectiveEventStatus);
  const dataError = loadError?.message;
  const handleRefreshEvents = () => {
    void refreshEventsCache(true).catch(() => undefined);
  };

  const filtered = events
    .filter((e) => `${e.title} ${gameLabel(e.game)}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      const group = ORDER.indexOf(a.status) - ORDER.indexOf(b.status);
      const time = new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
      return group || (a.status === 'completed' || a.status === 'canceled' ? -time : time);
    });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const paginated  = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  // ── Guards ────────────────────────────────────────────
  if (tokenLoading) return (
    <DashboardLayout contentScroll="contained"><div className="flex h-full items-center justify-center">
      <HashLoader label="Opening tournaments…" />
    </div></DashboardLayout>
  );

  if (tokenError) return (
    <DashboardLayout contentScroll="contained"><div className="flex h-full items-center justify-center">
      <div className="content-card content-card-padding text-center max-w-sm w-full">
        <p className="text-red-400 mb-4 body-text">{tokenError}</p>
        <button className="btn-primary w-full justify-center" onClick={refresh}>
          Retry
        </button>
      </div>
    </div></DashboardLayout>
  );

  return (
    <DashboardLayout contentScroll="contained">
    <div className="dashboard-module dashboard-page-shell h-full">

      <PageHeader title="Tournaments" actions={
        <Button size="sm" onClick={() => router.push('/tournaments/create')}>
          <Plus className="h-4 w-4" /> Create tournament
        </Button>
      } />
      <SmartInsights page="tournaments" className="mb-3" />

      <div className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-3 sm:space-y-3">
        {/* ── Filters ──────────────────────────────────── */}
        <div className="gaming-panel dashboard-toolbar mb-2 rounded-lg p-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search data-search-icon="" aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 icon-md text-muted-foreground" />
            <input data-search-input=""
              className="dashboard-module-input h-10 w-full pl-10 pr-4"
              placeholder="Search tournaments..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <select
            className="dashboard-module-input h-10 w-full sm:w-44"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">All</option>
            {ORDER.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
          <button
            className={buttonVariants({ variant: "outline", size: "lg" })}
            onClick={handleRefreshEvents}
            disabled={loadingData}
          >
            <RefreshCw className={`icon-sm ${loadingData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {dataError && (
          <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {dataError}
          </div>
        )}

        {/* ── Table ────────────────────────────────────── */}
        <div className="dashboard-table-shell">
          <div className="dashboard-table-wrap">
            <table className="dashboard-table">
            <thead className="bg-card">
              <tr>
                {['Tournament', 'Starts', 'Entries', 'Status'].map((head) => (
                  <th key={head} className="table-cell text-left text-xs font-semibold uppercase tracking-wider text-foreground">{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loadingData && !cachedEvents ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i} className="table-row animate-pulse">
                    {[...Array(4)].map((_, j) => (
                      <td key={j} className="table-cell"><div className="h-4 w-full max-w-[180px] rounded bg-muted/80" /></td>
                    ))}
                  </tr>
                ))
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={4} className="table-cell py-10 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Trophy className="h-10 w-10 text-muted-foreground/30" />
                      <p className="body-text-muted">
                        {search || statusFilter ? 'No tournaments match your filters.' : 'Host your first tournament. Players find it on the Hash website and enter from their phone.'}
                      </p>
                      {!search && !statusFilter && (
                        <Button onClick={() => router.push('/tournaments/create')}><Plus className="h-4 w-4" /> Create tournament</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((ev) => (
                  <tr key={ev.id} className="table-row cursor-pointer" onClick={() => router.push(`/tournaments/${ev.id}`)}>
                    <td className="table-cell">
                      <div className="flex items-center gap-3">
                        {ev.banner_image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={photo(ev.banner_image_url, 120)} onError={originalPhoto(ev.banner_image_url)} loading="lazy" decoding="async" alt="" className="h-10 w-10 flex-shrink-0 rounded-lg border border-border object-cover" />
                        ) : (
                          <div className="icon-blue flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg"><Trophy className="icon-md text-primary" /></div>
                        )}
                        <div className="min-w-0">
                          <a href={`/tournaments/${ev.id}`} className="table-cell-text font-medium hover:underline"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/tournaments/${ev.id}`); }}>{ev.title}</a>
                          <p className="text-xs text-muted-foreground">{gameLabel(ev.game)}, {ev.registration_fee ? `${rupees(ev.registration_fee)} entry` : 'free entry'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell body-text-muted">
                      {new Date(ev.start_at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                    </td>
                    <td className="table-cell body-text-muted tabular-nums">{ev.entries_count ?? 0}{ev.capacity_team ? ` of ${ev.capacity_team}` : ''}</td>
                    <td className="table-cell"><Badge variant={STATUS_TONE[ev.status]}>{STATUS_LABEL[ev.status]}</Badge></td>
                  </tr>
                ))
              )}
            </tbody>
            </table>
          </div>
        </div>

        {/* ── Pagination ───────────────────────────────── */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 flex-shrink-0">
            <p className="body-text-muted">
              Showing {(page - 1) * PER_PAGE + 1}–
              {Math.min(page * PER_PAGE, filtered.length)} of {filtered.length} results
            </p>
            <div className="flex items-center gap-1">
              <button
                className="btn-icon disabled:opacity-40"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft className="icon-md" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  onClick={() => setPage(n)}
                  className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                    page === n
                      ? 'bg-primary text-white'
                      : 'border border-border bg-card text-foreground hover:border-primary/45 hover:bg-muted/80'
                  }`}
                >
                  {n}
                </button>
              ))}
              <button
                className="btn-icon disabled:opacity-40"
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight className="icon-md" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
    </DashboardLayout>
  );
}
