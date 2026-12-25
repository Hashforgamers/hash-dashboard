import { FIELD_OF, emptyForm, feeWithPrize, formErrors, formFromEvent, formPayload, type TournamentForm } from "./tournament-setup";
import type { HostDetail, HostEvent, HostRole, PointsSystem, Stage } from "./organizer-api";

export const MAX_HOST_TEAMS = 512;

/** Usual number of teams in one custom room, for hints only. */
export const ROOM_SIZE: Record<string, number> = { bgmi: 20, freefire: 12 };

/** Official placement tables of 2026. The backend holds the same defaults. */
export const POINT_PRESETS: { id: string; label: string; system: PointsSystem }[] = [
  { id: "bgmi", label: "BGMI", system: { placement: [10, 6, 5, 4, 3, 2, 1, 1], kill: 1 } },
  { id: "freefire", label: "Free Fire", system: { placement: [12, 9, 8, 7, 6, 5, 4, 3, 2, 1], kill: 1 } },
];
export const defaultPoints = (game: string) => (POINT_PRESETS.find((p) => p.id === game) || POINT_PRESETS[0]).system;

export const KINDS = [["community", "Community"], ["college", "College or school"], ["esports_org", "Esports organization"], ["company", "Company"], ["creator", "Creator"]] as const;

export const HOST_RULES =
  "Join the room with the name you entered. A team that is 10 minutes late to its match loses it. No cheats, scripts, emulators where not allowed, or account sharing. Record your gameplay, because the organizer may ask for it. The organizer's decision is final.";

export interface HostForm extends TournamentForm {
  venueType: "online" | "venue"; venue: string; stream: string; discord: string; approval: boolean;
  /** "10, 6, 5" */
  placement: string; kill: string; qr: string; banner: string; bannerId: string;
}
export type HostErrors = Partial<Record<keyof HostForm, string>>;

const pointsText = (p: PointsSystem) => ({ placement: p.placement.join(", "), kill: String(p.kill) });

export function emptyHostForm(): HostForm {
  return { ...emptyForm(), game: "bgmi", format: "points_table", teamSize: "4", teams: "20", rules: HOST_RULES, venueType: "online", venue: "",
    stream: "", discord: "", approval: false, ...pointsText(defaultPoints("bgmi")), qr: "", banner: "", bannerId: "" };
}

export function hostFormFromEvent(e: HostEvent): HostForm {
  return {
    ...formFromEvent({ ...e, prize_source: e.prize_source === "sponsor" ? "sponsor" : "cafe" } as Parameters<typeof formFromEvent>[0]),
    venueType: e.venue_type, venue: e.venue || "", stream: e.stream_url || "", discord: e.discord_url || "", approval: e.entry_approval,
    ...pointsText(e.points_system || defaultPoints(e.game || "")), qr: e.qr_code_url || "", banner: e.banner_image_url || "", bannerId: e.banner_public_id || "",
  };
}

export function parsePoints(f: Pick<HostForm, "placement" | "kill">): PointsSystem | null {
  const placement = f.placement.split(/[\s,]+/).filter(Boolean).map(Number), kill = Number(f.kill || 0);
  const ok = placement.length > 0 && placement.length <= 100 && placement.every((n, i) => Number.isFinite(n) && n >= 0 && n <= 1000 && (!i || n <= placement[i - 1]));
  return ok && Number.isFinite(kill) && kill >= 0 && kill <= 100 ? { placement, kill } : null;
}

/** `publishing` also checks what players need to know before they enter. */
export function hostErrors(f: HostForm, now: Date, creating: boolean, publishing: boolean): HostErrors {
  const e: HostErrors = formErrors(f, now, creating, MAX_HOST_TEAMS);
  delete e.acceptFeeWithPrize;
  if (feeWithPrize(f)) e.fee = "Entry must be free when there is a prize. Take out the fee or the prizes.";
  if (f.format === "points_table" && !parsePoints(f)) e.placement = "Enter points from first place down, like 10, 6, 5";
  if (publishing && !f.rules.trim()) e.rules = "Write the rules, so every team knows them";
  if (publishing && f.venueType === "venue" && !f.venue.trim()) e.venue = "Enter the address";
  return e;
}

export function hostPayload(f: HostForm) {
  const { accept_fee_with_prize: _unused, ...base } = formPayload(f);
  return {
    ...base, prize_source: f.prizeSource === "sponsor" ? "sponsor" : "organizer", venue_type: f.venueType, venue: f.venueType === "venue" ? f.venue.trim() : "",
    stream_url: f.stream.trim(), discord_url: f.discord.trim(), entry_approval: f.approval, qr_code_url: f.charge ? f.qr : "",
    banner_image_url: f.banner || null, banner_public_id: f.bannerId || null, ...(f.format === "points_table" ? { points_system: parsePoints(f) } : {}),
  };
}

export const HOST_FIELD_OF: Record<string, keyof HostForm> = {
  ...FIELD_OF, venue: "venue", stream_url: "stream", discord_url: "discord", points_system: "placement", qr_code_url: "qr", banner_image_url: "banner",
};

export const atLeast = (role: HostRole, needed: HostRole) => ["referee", "manager", "owner"].indexOf(role) >= ["referee", "manager", "owner"].indexOf(needed);

export type HostTab = "teams" | "play" | "results" | "updates";

/** The one thing the host should do now. */
export function hostNextStep(d: Pick<HostDetail, "event" | "registrations" | "matches" | "stages" | "standings" | "winners">, now = new Date()):
  { title: string; hint: string; tab: HostTab; action?: string } {
  const { event, matches, stages, winners } = d;
  const active = d.registrations.filter((r) => r.status !== "canceled");
  const waiting = active.filter((r) => r.status === "pending").length;
  const confirmed = active.length - waiting;
  const points = event.format === "points_table";
  if (event.status === "canceled") return { title: "This tournament was canceled", hint: event.cancel_reason || "Teams were told.", tab: "teams" };
  if (event.status === "draft") return { title: "This is a draft", hint: "Only your team can see it.", tab: "teams", action: "publish" };
  if (winners.length) {
    const due = winners.filter((w) => w.prize && !w.prize_paid_at).length;
    return due ? { title: `${due} ${due === 1 ? "prize" : "prizes"} to pay`, hint: "Pay the teams, then mark each prize here. Your public page shows your record.", tab: "results", action: "Open prizes" }
      : { title: "All done", hint: "The results are public. Copy this tournament to run it again.", tab: "results" };
  }
  const disputes = matches.filter((m) => m.disputes.length).length;
  if (disputes) return { title: `${disputes} ${disputes === 1 ? "match needs" : "matches need"} your decision`, hint: "The teams do not agree on the result.", tab: "play", action: "Open matches" };
  if (matches.length || stages.length) {
    const last = stages[stages.length - 1];
    if (last && !last.groups.some((g) => g.lobbies.length)) return { title: `Add matches to ${last.name}`, hint: "Choose maps and times.", tab: "play", action: "Open groups" };
    const left = points ? last.groups.flatMap((g) => g.lobbies).filter((m) => !m.results_at).length : matches.filter((m) => !m.winner_team_id && !m.is_bye).length;
    if (left) return { title: `${left} ${left === 1 ? "match" : "matches"} to play`, hint: "Open the room for the teams, then enter the result.", tab: "play", action: points ? "Open groups" : "Open bracket" };
    return points && last.group_count > 1
      ? { title: `${last.name}: all matches are played`, hint: "Choose the teams that go through, or publish the results.", tab: "play", action: "Next stage" }
      : { title: "All matches are played", hint: "Check the winners and publish them.", tab: "results", action: "Publish results" };
  }
  if (waiting) return { title: `${waiting} ${waiting === 1 ? "team is" : "teams are"} waiting`, hint: event.registration_fee ? "Mark the fee as paid, or accept them." : "Accept or refuse them.", tab: "teams", action: "Check entries" };
  if (event.status === "completed") return { title: "This ended without results", hint: "You can still publish who won.", tab: "results", action: "Publish results" };
  if (confirmed < 2) return { title: "Get teams to enter", hint: "Share the link in your community.", tab: "updates", action: "Share" };
  const soon = new Date(event.start_at).getTime() - now.getTime() < 24 * 60 * 60 * 1000;
  return soon ? { title: `${confirmed} teams are in`, hint: points ? "Draw the groups when entries are complete." : "Make the bracket when entries are complete.", tab: "play", action: points ? "Draw groups" : "Make bracket" }
    : { title: `${confirmed} teams are in`, hint: "Draw the teams when entries close.", tab: "teams" };
}

/** Best `perGroup` teams of every group, best first. Teams that never played do not go through. */
export function qualifiers(stage: Stage, perGroup: number) {
  return stage.groups.flatMap((g) => g.standings.filter((r) => r.played > 0).slice(0, perGroup)).map((r) => r.registration_id);
}

/** Groups where the cut runs through teams with an equal score. */
export function tiedCuts(stage: Stage, perGroup: number) {
  return stage.groups.filter((g) => g.standings[perGroup] && g.standings[perGroup].played > 0 && g.standings[perGroup - 1]?.rank === g.standings[perGroup].rank).map((g) => g.name);
}

export type ResultDraft = Record<string, { placement: string; kills: string; penalty: string }>;

/** Rows to save from what the host typed, or the first problem. A team without a placement did not play. */
export function lobbyResults(draft: ResultDraft, names: Record<string, string>) {
  const rows: { registration_id: string; placement: number; kills: number; penalty: number }[] = [];
  const taken = new Map<number, string>();
  for (const [registration_id, v] of Object.entries(draft)) {
    const [placement, kills, penalty] = [v.placement, v.kills, v.penalty].map((x) => x.trim());
    if (!placement) {
      if (kills || Number(penalty)) return { error: `${names[registration_id]} has kills or a penalty but no placement` };
      continue;
    }
    const place = Number(placement);
    if (!Number.isInteger(place) || place < 1 || place > Object.keys(draft).length) return { error: `Placement of ${names[registration_id]} must be 1 to ${Object.keys(draft).length}` };
    if (taken.has(place)) return { error: `${taken.get(place)} and ${names[registration_id]} both have placement ${place}` };
    if (!/^\d*$/.test(kills)) return { error: `Kills of ${names[registration_id]} must be a whole number` };
    if (!/^\d*(\.\d{1,2})?$/.test(penalty)) return { error: `Penalty of ${names[registration_id]} must be a number` };
    taken.set(place, names[registration_id]);
    rows.push({ registration_id, placement: place, kills: Number(kills || 0), penalty: Number(penalty || 0) });
  }
  if (rows.length && !taken.has(1)) return { error: "Enter which team came first" };
  return { rows };
}

export const matchPoints = (system: PointsSystem | null, placement: number, kills: number, penalty: number) =>
  system && placement > 0 ? (system.placement[placement - 1] || 0) + kills * system.kill - penalty : 0;

/** Only https links typed by players or partners are ever opened. */
export const safeLink = (url?: string | null) => (url && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null);


/** "Team Alpha, 98…" or two pasted columns, one team on each line. The last part is a phone only if it looks like one. */
export function parseTeamLines(text: string) {
  return text.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean).map((line) => {
    const [, name, phone] = line.match(/^(.*?)\s*[,;\t]\s*(\+?[\d\s-]{8,})$/) || [];
    return name ? { line, name: name.trim(), phone: phone.trim() } : { line, name: line.replace(/[,;\t\s]+$/, ""), phone: "" };
  });
}
