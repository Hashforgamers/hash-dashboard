import { DASHBOARD_URL } from "@/src/config/env";
import { demoInstagramAnswer } from "@/lib/demo";

/** Instagram for this cafe. Every call goes through the dashboard service with the cafe's own
 * connected account; the Instagram token never reaches the browser. */

export class InstagramApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message);
    this.name = "InstagramApiError";
  }
}

export type IgProfile = {
  username: string;
  name?: string | null;
  profile_picture_url?: string | null;
  followers_count?: number | null;
  follows_count?: number | null;
  media_count?: number | null;
  biography?: string | null;
  website?: string | null;
};

export type IgStatus = {
  configured: boolean;
  connected: boolean;
  /** Permissions added since this cafe connected (for example insights): reconnect once to grant them. */
  missing_scopes?: string[];
  username?: string;
  connected_at?: string;
  token_expires_at?: string;
  last_error?: string | null;
  needs_reconnect?: boolean;
  error?: string;
  profile?: IgProfile;
};

export type IgBreakdownRow = { label: string; value: number };

export type IgInsights = {
  days: number;
  totals: Partial<Record<"reach" | "views" | "accounts_engaged" | "total_interactions" | "profile_links_taps", number | null>>;
  /** The same totals for the period before; missing until the server update is live. */
  previous?: IgInsights["totals"];
  follows: { followed?: number; unfollowed?: number } | null;
  reach_daily: { date: string; value: number }[];
  audience: { city: IgBreakdownRow[] | null; age: IgBreakdownRow[] | null; gender: IgBreakdownRow[] | null };
};

export type IgMedia = {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
};

export type IgReply = { id: string; text: string; username: string; timestamp?: string; hidden?: boolean };

export type IgComment = {
  id: string;
  text: string;
  username: string;
  timestamp?: string;
  like_count: number;
  hidden: boolean;
  answered: boolean;
  own: boolean;
  replies: IgReply[];
  media?: { id: string; caption: string; permalink?: string; thumbnail?: string; media_type?: string };
};

export type IgConversation = {
  id: string;
  updated_time?: string;
  customer: { id?: string; username?: string };
  last_message: { text: string; created_time?: string; from_cafe: boolean } | null;
};

export type IgThread = {
  id: string;
  customer: { id?: string; username?: string };
  messages: { id: string; text: string; created_time?: string; from_cafe: boolean }[];
  can_reply: boolean;
  last_customer_message_at?: string | null;
};

export type IgPostKind = "image" | "carousel" | "reel" | "story";
export type IgPost = {
  id: string;
  kind: IgPostKind;
  status: "processing" | "published" | "failed";
  media_id?: string | null;
  permalink?: string | null;
  error?: string | null;
  created_at: string;
};

function fallback(status: number) {
  if (status === 404 || status === 405) return "Instagram needs the latest server update, which is not live yet.";
  if (status === 401) return "Your login has expired. Sign in again and retry.";
  if (status === 403) return "Ask the cafe owner for Settings access to manage Instagram.";
  if (status >= 500) return "Instagram could not be reached. Try again in a moment.";
  return `Something went wrong (error ${status}). Try again.`;
}

export async function igCall<T>(vendorId: string | number, path: string, init?: { method?: string; body?: unknown; form?: FormData; timeoutMs?: number }): Promise<T> {
  const token = localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken") || "";
  const method = init?.method ?? (init?.body !== undefined || init?.form ? "POST" : "GET");
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (init?.body !== undefined) headers["Content-Type"] = "application/json";
  // Public demo: never call Instagram; answer as a cafe with nothing connected.
  const demo = demoInstagramAnswer(`/api/vendors/${vendorId}/instagram${path.split("?")[0]}`);
  if (demo) {
    const body = demo.body as { error?: string; code?: string };
    if (demo.status >= 400) throw new InstagramApiError(body.error || fallback(demo.status), demo.status, body.code);
    return demo.body as T;
  }
  let response: Response;
  try {
    response = await fetch(`${DASHBOARD_URL}/api/vendors/${vendorId}/instagram${path}`, {
      method,
      cache: "no-store",
      headers,
      signal: AbortSignal.timeout(init?.timeoutMs ?? 30000),
      body: init?.form ?? (init?.body === undefined ? undefined : JSON.stringify(init.body)),
    });
  } catch {
    throw new InstagramApiError("Could not reach the server. Check the connection and try again.", 0, "network");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new InstagramApiError(result?.error || fallback(response.status), response.status, result?.code);
  return result as T;
}

export const compact = (value?: number | null) =>
  value === null || value === undefined ? "—" : new Intl.NumberFormat("en-IN", { notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);

export function ago(value?: string | null) {
  if (!value) return "";
  const when = new Date(value.replace(/\+0000$/, "Z")).getTime();
  if (Number.isNaN(when)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - when) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(when).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/* ---------------------------------------------------------------- stories and post insights */

export type IgMetrics = Partial<Record<
  "reach" | "views" | "likes" | "comments" | "saved" | "shares" | "total_interactions" | "profile_visits" | "follows"
  | "replies" | "navigation" | "ig_reels_avg_watch_time", number | null>>;

export type IgStory = {
  id: string;
  media_type: "IMAGE" | "VIDEO";
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  /** null while Instagram has fewer than 5 viewers to report. */
  metrics: IgMetrics | null;
};

export type IgContentItem = IgMedia & { metrics: IgMetrics | null };
export type IgMediaInsights = { id: string; media_product_type: string; metrics: IgMetrics | null };

/* ---------------------------------------------------------------- growth: next steps, ideas, results */

export type IgActionDo = "copy_link" | "ideas" | "boost" | "story_idea" | "compose" | "pricing" | "messages" | "comments";
export type IgAction = {
  id: string; score: number; title: string; detail: string; do: IgActionDo; label: string;
  kind?: IgPostKind; post?: IgMedia;
};
export type IgIdea = {
  id: string; why: string; title: string; format: "image" | "reel"; captions: string[];
  /** Words for the ready-made picture; null for reels, which the cafe films. */
  art: { headline: string; subline: string; badge: string; footer: string } | null;
  shots: string[] | null;
};
export type IgFormat = "reel" | "photo" | "carousel";
export type IgGrowth = {
  days: number;
  cafe_name: string;
  results: {
    /** null until the tap counter's table exists. */
    taps: { total: number; previous: number; by_source: Record<string, number> } | null;
    bookings: { bookings: number; bookings_previous: number; new_gamers: number; new_gamers_previous: number } | null;
    post_days: { with_post: number; without: number; days_with_post: number; days_without: number } | null;
  };
  patterns: {
    days_since_post: number | null; posts_28d: number; posts_28d_capped: boolean;
    formats: { format: IgFormat; posts: number; avg_reach: number }[];
    best_time: { label: string; basis: "posts" | "cafe"; peak?: string } | null;
  };
  actions: IgAction[];
  ideas: IgIdea[];
};

/** Chats whose last message is the customer's and that Instagram still lets the cafe answer (24 hours). */
export function waitingChats(items: IgConversation[], now = Date.now()) {
  const DAY = 864e5;
  const waiting = items.flatMap((c) => {
    if (!c.last_message || c.last_message.from_cafe || !c.last_message.created_time) return [];
    const left = Date.parse(c.last_message.created_time.replace(/\+0000$/, "Z")) + DAY - now;
    return left > 0 && left <= DAY ? [left] : [];
  });
  return { count: waiting.length, soonestHours: waiting.length ? Math.max(1, Math.floor(Math.min(...waiting) / 36e5)) : null };
}

/** People waiting for an answer come before everything else on the list. */
export function replyActions(chats: { count: number; soonestHours: number | null } | null, comments: number | null): IgAction[] {
  const out: IgAction[] = [];
  if (chats?.count) out.push({
    id: "dms", score: 100, do: "messages", label: "Reply",
    title: chats.count === 1 ? "1 customer is waiting for a reply" : `${chats.count} customers are waiting for a reply`,
    detail: `Instagram closes the first chat in ${chats.soonestHours} hour${chats.soonestHours === 1 ? "" : "s"}. After that you can't answer until they write again.`,
  });
  if (comments) out.push({
    id: "comments", score: 80, do: "comments", label: "Answer",
    title: comments === 1 ? "1 comment has no reply" : `${comments} comments have no reply`,
    detail: "Other people read the answers too, so one reply on price or timing helps everyone who sees the post.",
  });
  return out;
}

/** Percent change, or null when the earlier number is missing or too small to compare with. */
export function change(now?: number | null, before?: number | null) {
  if (now == null || before == null || before < 5) return null;
  return Math.round(((now - before) / before) * 100);
}

/* ---------------------------------------------------------------- Meta ads */

export type AdAccount = {
  id: string; name: string; currency: string; status: string; min_daily_budget: number | null;
  has_payment_method: boolean; business?: string | null;
};
export type AdPage = { id: string; name: string; instagram_id?: string | null; instagram_username?: string | null };

export type AdsStatus = {
  configured: boolean;
  connected: boolean;
  user_name?: string;
  token_expires_at?: string | null;
  missing_scopes?: string[];
  needs_reconnect?: boolean;
  error?: string;
  ad_accounts?: AdAccount[];
  pages?: AdPage[];
  ad_account?: AdAccount | null;
  page?: AdPage | null;
  issues?: string[];
  ready?: boolean;
};

export type AdInsights = {
  spend: number | null; reach: number | null; impressions: number | null; clicks: number | null;
  ctr: number | null; cpm: number | null; cpc: number | null; frequency: number | null;
  results?: number | null; result_label?: string | null; cost_per_result?: number | null;
};

export type BoostGoal = "reach" | "engagement" | "messages" | "website";

export type AdCampaign = {
  id: string; name: string; objective: string; status: "ACTIVE" | "PAUSED" | string; effective_status: string;
  review: "PENDING_REVIEW" | "DISAPPROVED" | "WITH_ISSUES" | null; review_feedback: string | null;
  daily_budget: number | null; lifetime_budget: number | null; start_time?: string; stop_time?: string; created_time?: string;
  insights: AdInsights;
  boost: { media_id: string; goal: BoostGoal; thumbnail?: string | null; caption?: string | null; permalink?: string | null; created_by: string } | null;
};

export type AdsOverview = {
  days: number; currency: string; totals: AdInsights;
  daily: { date: string; spend: number; reach: number; clicks: number }[];
  items: AdCampaign[];
};

export type BoostOptions = {
  eligible: boolean; reason: string | null; currency: string; min_daily_budget: number | null; max_days: number;
  location: { latitude: number | null; longitude: number | null; pincode: string | null; address?: string | null } | null;
};

export type Boost = {
  id: string; status: "creating" | "active" | "failed"; media_id: string; goal: BoostGoal; daily_budget: number;
  days: number; currency: string; campaign_id: string | null; error: string | null; created_at: string;
};

export const money = (value: number | null | undefined, currency = "INR") =>
  value === null || value === undefined ? "—"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: value >= 1000 || Number.isInteger(value) ? 0 : 2 }).format(value);
