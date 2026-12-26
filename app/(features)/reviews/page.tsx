"use client";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/app/components/page-header";
import { SmartInsights } from "@/app/components/smart-insights";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DashboardLayout } from "@/app/(layout)/dashboard-layout";
import { Star, MessageSquare, EyeOff, Eye, Search } from "lucide-react";
import {
  getReviewSummary,
  listReviews,
  respondToReview,
  updateReviewStatus,
  ReviewItem,
  ReviewSummary,
} from "@/lib/review-api";
import { useModuleCache } from "@/app/hooks/useModuleCache";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import { MobileCompactCard } from "@/components/ui/mobile-compact-card";
import { readEnumParam, readStringParam, updateSearchParams } from "@/lib/deeplink";
import { SectionSkeleton, InlineSkeleton } from "@/components/ui/section-skeleton"
import { HashLoader } from "@/components/ui/hash-loader"

function formatDate(value?: string | null) {
  if (!value) return "--";
  const date = new Date(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function RatingStars({ rating }: { rating: number }) {
  const safe = Math.max(0, Math.min(5, rating));
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`h-4 w-4 ${n <= safe ? "text-amber-400 fill-amber-400" : "text-muted-foreground"}`}
        />
      ))}
    </div>
  );
}

function ReviewsPageContent() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { vendorId } = useDashboardData();
  const [token, setToken] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [ratingFilter, setRatingFilter] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({});
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [deepLinkReady, setDeepLinkReady] = useState(false);

  const summaryKey = vendorId ? `reviews_summary:${vendorId}` : "reviews_summary:0";
  const listKey = vendorId ? `reviews_list:${vendorId}:${statusFilter}:${ratingFilter}:${debouncedSearch}` : "reviews_list:0";
  const versionKey = vendorId ? `reviews:${vendorId}` : "reviews:0";

  const summaryFetcher = async () => {
    if (!token) throw new Error("Missing token");
    return getReviewSummary(token, vendorId || undefined);
  };

  const listFetcher = async () => {
    if (!token) throw new Error("Missing token");
    return listReviews(token, {
      status: statusFilter,
      rating: ratingFilter || undefined,
      search: debouncedSearch || undefined,
      limit: 50,
      offset: 0,
      vendor_id: vendorId || undefined,
    });
  };

  const { data: cachedSummary, refresh: refreshSummaryCache } = useModuleCache<ReviewSummary>(
    summaryKey,
    summaryFetcher,
    120000,
    versionKey, Boolean(token && vendorId)
  );
  const { data: cachedList, refresh: refreshListCache } = useModuleCache<{ items: ReviewItem[] }>(
    listKey,
    listFetcher,
    120000,
    versionKey, Boolean(token && vendorId)
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const accessToken =
      localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken");
    setToken(accessToken);
  }, []);

  useEffect(() => {
    const linkedStatus = readEnumParam(searchParams, "status", ["all", "published", "hidden"], "all");
    const linkedRating = readStringParam(searchParams, "rating", "");
    const linkedSearch = readStringParam(searchParams, "q", "");
    setStatusFilter(linkedStatus);
    setRatingFilter(linkedRating);
    setSearch(linkedSearch);
    setDeepLinkReady(true);
  }, []);

  const refreshSummary = async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const data = await refreshSummaryCache(true);
      setSummary(data || null);
    } catch (error) {
      setSummary(null);
      setSummaryError(error instanceof Error ? error.message : "Failed to load review summary");
    } finally {
      setLoadingSummary(false);
    }
  };

  const refreshReviews = async () => {
    setLoading(true);
    setReviewsError(null);
    try {
      const data = await refreshListCache(true);
      setReviews(data?.items || []);
    } catch (error) {
      setReviews([]);
      setReviewsError(error instanceof Error ? error.message : "Failed to load reviews");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    if (cachedSummary) {
      setSummary(cachedSummary);
      setLoadingSummary(false);
      return;
    }
    refreshSummary();
  }, [token, cachedSummary]);

  useEffect(() => {
    if (!token) return;
    if (cachedList?.items) {
      setReviews(cachedList.items);
      setLoading(false);
      return;
    }
    refreshReviews();
  }, [token, cachedList, statusFilter, ratingFilter, debouncedSearch]);

  useEffect(() => {
    if (!deepLinkReady) return;
    const next = updateSearchParams(searchParams, {
      status: statusFilter === "all" ? null : statusFilter,
      rating: ratingFilter || null,
      q: search || null,
    });
    const currentQuery = searchParams.toString();
    const nextQuery = next.toString();
    if (currentQuery === nextQuery) return;
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [deepLinkReady, statusFilter, ratingFilter, search, pathname, router, searchParams]);

  const breakdown = useMemo(() => {
    const total = summary?.total || 0;
    return [5, 4, 3, 2, 1].map((n) => {
      const count = summary ? summary[`r${n}` as keyof ReviewSummary] : 0;
      const pct = total > 0 ? Math.round((Number(count || 0) / total) * 100) : 0;
      return { rating: n, count: Number(count || 0), pct };
    });
  }, [summary]);

  const handleRespond = async (reviewId: string) => {
    if (!token) return;
    const draft = (responseDrafts[reviewId] || "").trim();
    if (!draft) return;
    setActioningId(reviewId);
    try {
      await respondToReview(token, reviewId, draft);
      setResponseDrafts((prev) => ({ ...prev, [reviewId]: "" }));
      await refreshReviews();
      setReviewsError(null);
    } catch (error) {
      setReviewsError(error instanceof Error ? error.message : "Failed to respond review");
    } finally {
      setActioningId(null);
    }
  };

  const handleToggleStatus = async (reviewId: string, status: "published" | "hidden") => {
    if (!token) return;
    const previous = reviews.find((review) => review.id === reviewId)?.status;
    const showStatus = (value: typeof status) =>
      setReviews((rows) => rows.map((row) => (row.id === reviewId ? { ...row, status: value } : row)));
    // Show the change at once; put it back if the server refuses.
    showStatus(status);
    setActioningId(reviewId);
    let saved = false;
    try {
      await updateReviewStatus(token, reviewId, status);
      saved = true;
      await refreshReviews();
      await refreshSummary();
      setReviewsError(null);
      setSummaryError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update review status";
      if (!saved && previous) showStatus(previous);
      setReviewsError(message);
    } finally {
      setActioningId(null);
    }
  };

  return (
    <DashboardLayout contentScroll="contained">
      <div className="dashboard-module dashboard-page-shell h-full">
        <PageHeader title="Reviews" />
        <SmartInsights page="reviews" className="mb-3" />

        <div className="reviews-summary grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="gaming-panel rounded-lg border border-border bg-muted/45 p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Average Rating</p>
            <div className="mt-2 flex items-center gap-3">
              <span className="text-2xl font-semibold text-foreground sm:text-3xl">
                {Number.isFinite(Number(summary?.average)) && summary?.total ? Number(summary.average).toFixed(2) : "--"}
              </span>
              <RatingStars rating={summary?.average || 0} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {loadingSummary ? <InlineSkeleton className="w-28" label="Loading summary" /> : `Based on ${summary?.total || 0} reviews`}
            </p>
          </div>

          <div className="gaming-panel rounded-lg border border-border bg-muted/45 p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Ratings Breakdown</p>
            <div className="mt-3 space-y-2">
              {breakdown.map((row) => (
                <div key={row.rating} className="flex items-center gap-3">
                  <span className="w-6 text-xs text-muted-foreground">{row.rating}★</span>
                  <div className="h-2 flex-1 rounded-full bg-muted/70">
                    <div
                      className="h-2 rounded-full bg-emerald-400/80"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right text-xs text-muted-foreground">{row.count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="gaming-panel rounded-lg border border-border bg-muted/45 p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Filters</p>
            <div className="dashboard-filter-stack mt-3">
              <select
                className="dashboard-module-input h-10 w-full"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="published">Published</option>
                <option value="hidden">Hidden</option>
              </select>
              <select
                className="dashboard-module-input h-10 w-full"
                value={ratingFilter}
                onChange={(e) => setRatingFilter(e.target.value)}
              >
                <option value="">All Ratings</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>{n} Stars</option>
                ))}
              </select>
              <div className="relative">
                <Search data-search-icon="" aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input data-search-input=""
                  className="dashboard-module-input h-9 w-full pl-10 pr-3 sm:h-10"
                  placeholder="Search reviews..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {summaryError ? (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
            Summary sync issue: {summaryError}
          </div>
        ) : null}
        {reviewsError ? (
          <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
            Reviews sync issue: {reviewsError}
          </div>
        ) : null}

        <div className="reviews-list gaming-panel rounded-lg border border-border bg-muted/45">
          <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2.5">
            <h2 className="section-title">Recent Reviews</h2>
            <span className="text-xs text-muted-foreground">{reviews.length} items</span>
          </div>
          <div className="reviews-list-content">
            {loading ? (
              <SectionSkeleton variant="list" rows={4} label="Loading reviews" />
            ) : reviews.length === 0 ? (
              <div className="dashboard-empty-state text-sm">No reviews yet.</div>
            ) : (
              <div className="space-y-3">
                {reviews.map((review) => (
                  <MobileCompactCard key={review.id} className="bg-card sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {review.user?.name || "Anonymous"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(review.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <RatingStars rating={review.rating} />
                        <span className="text-xs text-muted-foreground">{review.rating}/5</span>
                      </div>
                    </div>

                    {review.title && (
                      <p className="mt-3 text-sm font-medium text-foreground">{review.title}</p>
                    )}
                    {review.comment && (
                      <p className="mt-1 text-sm text-muted-foreground">{review.comment}</p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className={`rounded-full px-2 py-1 ${review.status === "published" ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
                        {review.status === "published" ? "Published" : "Hidden"}
                      </span>
                      {review.response_text && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-primary">
                          <MessageSquare className="h-3 w-3" />
                          Responded
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-2 sm:mt-4">
                      <textarea
                        className="w-full rounded-lg border border-border bg-card p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/60"
                        rows={3}
                        placeholder="Write a response to this review..."
                        value={responseDrafts[review.id] ?? review.response_text ?? ""}
                        onChange={(e) =>
                          setResponseDrafts((prev) => ({ ...prev, [review.id]: e.target.value }))
                        }
                      />
                      <div className="flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center">
                        <button
                          className={buttonVariants({ variant: "soft-info", size: "sm" })}
                          onClick={() => handleRespond(review.id)}
                          disabled={actioningId === review.id}
                        >
                          <MessageSquare className="h-4 w-4" />
                          {review.response_text ? "Update Response" : "Send Response"}
                        </button>
                        {review.status === "published" ? (
                          <button
                            className={buttonVariants({ variant: "soft-danger", size: "sm" })}
                            onClick={() => handleToggleStatus(review.id, "hidden")}
                            disabled={actioningId === review.id}
                          >
                            <EyeOff className="h-4 w-4" />
                            Hide
                          </button>
                        ) : (
                          <button
                            className={buttonVariants({ variant: "soft-success", size: "sm" })}
                            onClick={() => handleToggleStatus(review.id, "published")}
                            disabled={actioningId === review.id}
                          >
                            <Eye className="h-4 w-4" />
                            Publish
                          </button>
                        )}
                      </div>
                    </div>
                  </MobileCompactCard>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

export default function ReviewsPage() {
  return (
    <Suspense fallback={<DashboardLayout contentScroll="contained"><HashLoader label="Loading reviews…" /></DashboardLayout>}>
      <ReviewsPageContent />
    </Suspense>
  );
}
