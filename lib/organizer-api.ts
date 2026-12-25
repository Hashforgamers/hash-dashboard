import { DASHBOARD_URL } from "@/src/config/env";
import { ApiError, httpJson } from "@/lib/http-client";
import type { EventItem, PrizeRow, Registration, Standing, TournamentMatch } from "@/lib/event-api";

const BASE = `${DASHBOARD_URL || "http://localhost:5000"}/api/organizer`;
const TOKEN = "hash_organizer_token_v1";

export type HostStatus = "draft" | "submitted" | "verified" | "rejected" | "suspended";
export type HostRole = "owner" | "manager" | "referee";

export interface Organizer {
  id: number; name: string; slug: string | null; kind: string; contact_name: string | null; phone: string | null; city: string | null;
  about: string | null; logo_url: string | null; website_url: string | null; instagram_url: string | null; discord_url: string | null;
  youtube_url: string | null; experience: string | null; registration_number: string | null; games: string[]; status: HostStatus;
  review_note: string | null; verified_at: string | null; missing: string[];
}
export interface HostMember { id: number; email: string; name: string | null; role: HostRole; last_login_at: string | null }
export interface Me { member: HostMember; organizer: Organizer }

export interface PointsSystem { placement: number[]; kill: number }
export interface HostEvent extends Omit<EventItem, "prize_source" | "payment_mode"> {
  prize_source?: string; payment_mode?: string; qr_code_url?: string | null;
  venue_type: "online" | "venue"; venue: string | null; stream_url: string | null; discord_url: string | null;
  entry_approval: boolean; points_system: PointsSystem | null;
  attention?: { pending: number; disputes: number; prizes_due: number; playing: boolean };
}
export interface CaptainReport {
  team_id: string; team_name: string | null; winner_team_id: string | null; team_a_score: number | null; team_b_score: number | null;
  screenshot_url: string | null; notes: string | null; created_at: string;
}
export interface HostMatch extends TournamentMatch {
  room_id: string | null; room_password: string | null; room_released_at: string | null;
  reports: CaptainReport[]; disputes: { team_name: string | null; reason: string | null; created_at: string }[];
}
export interface GroupRow {
  registration_id: string; team_id: string; team_name: string; group_number: number; slot_number: number; rank: number; played: number;
  wins: number; placement_points: number; kills: number; penalty: number; points: number;
}
export interface Lobby {
  id: string; group_number: number; match_number: number; map_name: string | null; scheduled_at: string | null; room_id: string | null;
  room_password: string | null; room_released_at: string | null; results_at: string | null;
  results: { registration_id: string; placement: number; kills: number; penalty: number; points: number }[];
}
export interface Group { group_number: number; name: string; standings: GroupRow[]; lobbies: Lobby[] }
export interface Stage { id: string; position: number; name: string; group_count: number; finished: boolean; groups: Group[] }
export interface PrizeWinner {
  rank: number; team_id: string; team_name: string | null; prize: PrizeRow | null; prize_paid_at: string | null; prize_reference: string | null;
  prize_confirmed_at: string | null;
}
export interface Activity { id: number; actor: string; action: string; event_id: string | null; created_at: string }
export interface HostDetail {
  event: HostEvent; registrations: Registration[]; matches: HostMatch[]; stages: Stage[]; standings: Standing[]; winners: PrizeWinner[];
  announcements: { id: number; body: string; created_at: string }[]; activity: Activity[];
}

export const hostToken = () => { try { return localStorage.getItem(TOKEN) || ""; } catch { return ""; } };
export const saveHostToken = (token: string) => localStorage.setItem(TOKEN, token);
export const clearHostToken = () => { try { localStorage.removeItem(TOKEN); } catch { /* storage is off */ } };

/** The code of an API error, such as "has_results". */
export const errorCode = (error: unknown) => (error instanceof ApiError ? (error.details as { code?: string } | null)?.code : undefined);
export const errorField = (error: unknown) => (error instanceof ApiError ? (error.details as { field?: string } | null)?.field : undefined);

export async function hostApi<T = { ok: boolean }>(path: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<T> {
  try {
    return await httpJson<T>(BASE + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${hostToken()}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: 30_000, // the first call may wake the server
      retries: method === "GET" ? 1 : 0,
    });
  } catch (error) {
    if (errorCode(error) === "signed_out") {
      clearHostToken();
      if (!window.location.pathname.startsWith("/organizer/login")) window.location.replace("/organizer/login");
    }
    throw error;
  }
}

export async function uploadHostImage(file: File, kind: "banner" | "logo" | "qr") {
  if (file.size > 5 * 1024 * 1024) throw new Error("The picture can be at most 5 MB");
  const form = new FormData();
  form.append("image", file);
  form.append("kind", kind);
  return httpJson<{ url: string; public_id: string }>(`${BASE}/upload`, {
    method: "POST", headers: { Authorization: `Bearer ${hostToken()}` }, body: form, timeoutMs: 40_000, retries: 0,
  });
}
