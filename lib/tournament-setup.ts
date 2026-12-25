/** Local datetime inputs retain the cafe operator's browser timezone. */
export function localDateTime(date: Date | null): string {
  if (!date || !Number.isFinite(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Ends 5 hours later; online entries close an hour before the start, or at the start when that hour has begun. */
export function suggestedSchedule(start: Date, now = new Date()) {
  const deadline = new Date(start.getTime() - 60 * 60 * 1000);
  return { end: new Date(start.getTime() + 5 * 60 * 60 * 1000), deadline: deadline > now ? deadline : new Date(start) };
}

/** The next `count` days, today first. */
export const nextDays = (count: number, now = new Date()) =>
  Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));

export const sameDay = (a: Date | null, b: Date) => a?.toDateString() === b.toDateString();

/** `day` at the clock time of `time`. */
export const atTime = (day: Date, hours: number, minutes: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);

/** "Saturday Night Valorant Cup", until the host types another name. */
export function suggestedTitle(game: string, start: Date | null) {
  const day = start ? `${start.toLocaleDateString('en-IN', { weekday: 'long' })} ${start.getHours() >= 17 ? 'Night ' : ''}` : '';
  return `${day}${game} Cup`.slice(0, 100);
}

export function quickTournamentStart(choice: 'today' | 'tomorrow' | 'weekend', now = new Date()) {
  const start = new Date(now);
  const days = choice === 'tomorrow' ? 1 : choice === 'weekend' ? (6 - now.getDay() + 7) % 7 : 0;
  start.setDate(start.getDate() + days);
  start.setHours(18, 0, 0, 0);
  if (start <= now) {
    if (choice === 'weekend') start.setDate(start.getDate() + 7);
    else { start.setTime(now.getTime()); start.setHours(start.getHours() + 2, 0, 0, 0); }
  }
  return start;
}

export function playerCapacity(teams: string, teamSize: number): string {
  const count = Number(teams);
  return Number.isInteger(count) && count > 0 && Number.isInteger(teamSize) && teamSize > 0
    ? String(count * teamSize) : '';
}

// ─── Create / edit form ───────────────────────────────────────────────────────

export type Format = 'single_elimination' | 'points_table';

/** Defaults a cafe would pick anyway; every one can be changed. The slug is what the app and website read. */
export const GAMES: { slug: string; label: string; short: string; color: string; teamSize: number; format: Format }[] = [
  { slug: 'valorant', label: 'Valorant', short: 'VAL', color: '#e5404d', teamSize: 5, format: 'single_elimination' },
  { slug: 'cs2', label: 'Counter-Strike 2', short: 'CS2', color: '#c98216', teamSize: 5, format: 'single_elimination' },
  { slug: 'bgmi', label: 'BGMI', short: 'BGMI', color: '#2f7f86', teamSize: 4, format: 'points_table' },
  { slug: 'freefire', label: 'Free Fire', short: 'FF', color: '#d9541e', teamSize: 4, format: 'points_table' },
  { slug: 'fc26', label: 'EA FC 26', short: 'FC26', color: '#188a52', teamSize: 1, format: 'single_elimination' },
  { slug: 'fc25', label: 'EA FC 25', short: 'FC25', color: '#2b6cb0', teamSize: 1, format: 'single_elimination' },
  { slug: 'tekken8', label: 'Tekken 8', short: 'TK8', color: '#7c4dcc', teamSize: 1, format: 'single_elimination' },
  { slug: 'dota2', label: 'Dota 2', short: 'DOTA', color: '#a83232', teamSize: 5, format: 'single_elimination' },
  { slug: 'gta5', label: 'GTA V', short: 'GTA', color: '#4d7c2a', teamSize: 1, format: 'points_table' },
];

export const gameLabel = (slug?: string | null) =>
  GAMES.find((g) => g.slug === slug)?.label || (slug === 'custom' || !slug ? 'Other game' : slug);

export const FORMAT_LABEL: Record<Format, string> = { single_elimination: 'Knockout', points_table: 'Points table' };

/** "5000", "gaming mouse" or "5000 + gaming mouse" as the host typed it. */
export function parsePrize(text: string) {
  const [, cash = '', rest = ''] = text.trim().match(/^(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:$|(?:\/-)?\s*\+\s*(.*)$|\/-$)/i) || [];
  return cash ? { amount: Number(cash.replace(/,/g, '')), label: rest.trim() } : { amount: 0, label: text.trim() };
}

/** A brand shown with the tournament. `main` is the one that presents it. */
export interface SponsorInput { name: string; url: string; logo: string; main: boolean }

export const MAX_SPONSORS = 6;

export interface TournamentForm {
  title: string;
  game: string;
  /** Typed name when `game` is "other". */
  otherGame: string;
  format: Format;
  teamSize: string;
  substitutes: string;
  teams: string;
  start: Date | null;
  end: Date | null;
  deadline: Date | null;
  /** Minutes before the start when players can check in on their phone; "" = staff check them in. */
  checkInLead: string;
  charge: boolean;
  fee: string;
  acceptFeeWithPrize: boolean;
  /** By position, first place first. */
  prizes: string[];
  prizeSource: 'cafe' | 'sponsor';
  /** Who gives the prizes, when it is not the cafe. */
  sponsor: string;
  sponsors: SponsorInput[];
  rules: string;
  description: string;
  server: string;
  maps: string;
}

export const DEFAULT_RULES =
  'Be at the cafe 15 minutes before the start and check in at the desk. A team that is 10 minutes late to its match loses it. No cheats, scripts or account sharing. The staff decision is final.';

export function emptyForm(): TournamentForm {
  return {
    title: '', game: 'valorant', otherGame: '', format: 'single_elimination', teamSize: '5', substitutes: '0', teams: '8',
    start: null, end: null, deadline: null, checkInLead: '60', charge: false, fee: '', acceptFeeWithPrize: false,
    prizes: [], prizeSource: 'cafe', sponsor: '', sponsors: [], rules: DEFAULT_RULES, description: '', server: '', maps: '',
  };
}

interface SavedEvent {
  title: string; description?: string | null; game?: string; format?: string; team_size?: number; max_team_size?: number;
  capacity_team?: number | null; start_at: string; end_at: string; registration_deadline?: string | null;
  check_in_starts_at?: string | null; registration_fee?: number; prize_pool?: number; fee_prize_ack_at?: string | null;
  prize_breakdown?: { rank: number; label: string; amount: number }[]; prize_source?: string; sponsor_name?: string | null;
  sponsors?: { name: string; logo_url: string; url: string; presenter: boolean }[];
  match_rules?: string | null; server?: string | null; map_pool?: string[];
}

/** An existing tournament as form values. `copy` drops the dates, so the same cup can run again. */
export function formFromEvent(e: SavedEvent, copy = false): TournamentForm {
  const known = GAMES.some((g) => g.slug === e.game);
  const size = e.team_size || 1;
  const start = new Date(e.start_at);
  const lead = e.check_in_starts_at ? Math.round((start.getTime() - new Date(e.check_in_starts_at).getTime()) / 60000) : 0;
  const saved = e.prize_breakdown || [];
  const last = saved.reduce((max, p) => Math.max(max, p.rank), 0);
  // The form lists positions without gaps; a tournament from the old form only has a total.
  const prizes = last
    ? Array.from({ length: last }, (_, i) => saved.find((p) => p.rank === i + 1)).map((p) => [p?.amount || '', p?.label].filter(Boolean).join(' + '))
    : e.prize_pool ? [String(e.prize_pool)] : [];
  return {
    title: e.title,
    game: known ? e.game! : 'other',
    otherGame: known || e.game === 'custom' ? '' : e.game || '',
    format: e.format === 'points_table' ? 'points_table' : 'single_elimination',
    teamSize: String(size),
    substitutes: String(Math.max(0, (e.max_team_size || size) - size)),
    teams: e.capacity_team ? String(e.capacity_team) : '',
    start: copy ? null : start,
    end: copy ? null : new Date(e.end_at),
    deadline: copy || !e.registration_deadline ? null : new Date(e.registration_deadline),
    checkInLead: lead > 0 ? String(lead) : '',
    charge: (e.registration_fee || 0) > 0,
    fee: e.registration_fee ? String(e.registration_fee) : '',
    acceptFeeWithPrize: !copy && Boolean(e.fee_prize_ack_at),
    prizes,
    prizeSource: e.prize_source === 'sponsor' ? 'sponsor' : 'cafe',
    sponsor: e.sponsor_name || '',
    sponsors: (e.sponsors || []).map((s) => ({ name: s.name, url: s.url, logo: s.logo_url, main: s.presenter })),
    rules: e.match_rules || '',
    description: e.description || '',
    server: e.server || '',
    maps: (e.map_pool || []).join(', '),
  };
}

export const cleanPrizes = (f: TournamentForm) =>
  f.prizes.map((p, i) => ({ rank: i + 1, ...parsePrize(p) })).filter((p) => p.amount || p.label);

export const feeWithPrize = (f: TournamentForm) => f.charge && Number(f.fee) > 0 && cleanPrizes(f).length > 0;

const whole = (value: string, low: number, high: number) => /^\d+$/.test(value.trim()) && Number(value) >= low && Number(value) <= high;
const money = (value: string) => /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 9999999;

/** One message per input, keyed by the form field. Empty object = ready to save. */
export function formErrors(f: TournamentForm, now = new Date(), creating = false, maxTeams = 128): Partial<Record<keyof TournamentForm, string>> {
  const e: Partial<Record<keyof TournamentForm, string>> = {};
  if (f.title.trim().length < 3) e.title = 'Give the tournament a name of at least 3 letters';
  if (f.game === 'other' && !f.otherGame.trim()) e.otherGame = 'Type the name of the game';
  if (!whole(f.teamSize, 1, 20)) e.teamSize = 'Between 1 and 20';
  if (!whole(f.substitutes || '0', 0, 20 - (Number(f.teamSize) || 0))) e.substitutes = 'A team can have at most 20 players in all';
  if (!whole(f.teams, 2, maxTeams)) e.teams = `Between 2 and ${maxTeams}`;
  if (!f.start) e.start = 'Choose when it starts';
  else if (creating && f.start <= now) e.start = 'This time has already passed';
  if (!f.end) e.end = 'Choose when it ends';
  else if (f.start && f.end <= f.start) e.end = 'The end must be after the start';
  else if (f.end <= now) e.end = 'This time has already passed';
  if (f.deadline && f.start && f.deadline > f.start) e.deadline = 'Entries must close before the start';
  if (f.charge && !(money(f.fee) && Number(f.fee) > 0)) e.fee = 'Enter the fee, or make it free';
  if (cleanPrizes(f).some((p) => p.amount > 9999999)) e.prizes = 'A cash prize can be at most ₹99,99,999';
  if (f.prizeSource === 'sponsor' && cleanPrizes(f).length && !f.sponsor.trim()) e.sponsor = "Enter the sponsor's name";
  const names = f.sponsors.map((s) => s.name.trim().toLowerCase());
  if (names.some((n) => !n)) e.sponsors = 'Give each sponsor a name, or remove it';
  else if (new Set(names).size !== names.length) e.sponsors = 'Two sponsors have the same name';
  else if (f.sponsors.some((s) => s.url.trim() && !/^(https?:\/\/)?[^\s/@]+\.[^\s/@]+(\/\S*)?$/i.test(s.url.trim()))) e.sponsors = 'Enter each website like brand.com';
  if (feeWithPrize(f) && !f.acceptFeeWithPrize) e.acceptFeeWithPrize = 'Accept the notice to charge a fee with a prize';
  return e;
}

/** The body for POST /api/vendor/events/ and PATCH /api/vendor/events/<id>. */
export function formPayload(f: TournamentForm) {
  const size = Number(f.teamSize);
  const prizes = cleanPrizes(f);
  const lead = Number(f.checkInLead) || 0;
  return {
    title: f.title.trim(),
    description: f.description.trim() || null,
    game: f.game === 'other' ? f.otherGame.trim() : f.game,
    format: f.format,
    team_size: size,
    min_team_size: size,
    max_team_size: size + (Number(f.substitutes) || 0),
    capacity_team: Number(f.teams),
    capacity_player: Number(f.teams) * size,
    allow_solo: size === 1,
    allow_individual: size === 1,
    start_at: f.start!.toISOString(),
    end_at: f.end!.toISOString(),
    registration_deadline: f.deadline ? f.deadline.toISOString() : null,
    check_in_starts_at: lead ? new Date(f.start!.getTime() - lead * 60000).toISOString() : null,
    registration_fee: f.charge ? Number(f.fee) : 0,
    prize_breakdown: prizes,
    prize_pool: prizes.reduce((sum, p) => sum + p.amount, 0),
    prize_source: f.prizeSource,
    sponsor_name: f.prizeSource === 'sponsor' && prizes.length ? f.sponsor.trim() : null,
    sponsors: f.sponsors.map((s) => ({ name: s.name.trim(), url: s.url.trim(), logo_url: s.logo, presenter: s.main })),
    accept_fee_with_prize: feeWithPrize(f) && f.acceptFeeWithPrize,
    match_rules: f.rules.trim() || null,
    server: f.server.trim() || null,
    map_pool: f.maps.split(',').map((m) => m.trim()).filter(Boolean),
  };
}

/** Backend field names to form fields, so its message lands under the right input. */
export const FIELD_OF: Record<string, keyof TournamentForm> = {
  title: 'title', game: 'otherGame', format: 'format', team_size: 'teamSize', min_team_size: 'teamSize', max_team_size: 'substitutes',
  capacity_team: 'teams', start_at: 'start', end_at: 'end', registration_deadline: 'deadline', registration_fee: 'fee',
  prize_breakdown: 'prizes', prize_pool: 'prizes', sponsor_name: 'sponsor', sponsors: 'sponsors', match_rules: 'rules', description: 'description',
  server: 'server', map_pool: 'maps',
};

export const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export function prizeText(p: { amount: number; label: string }) {
  return [p.amount ? rupees(p.amount) : '', p.label].filter(Boolean).join(' + ');
}

/** What a knockout round is called, counted from the final. */
export function roundName(round: number, rounds: number) {
  return ['Final', 'Semi-finals', 'Quarter-finals'][rounds - round] || `Round ${round}`;
}

/** Public page of a tournament. /cup/ and not /tournaments/, because the current app versions
 * catch hashforgamers.com/tournaments/* links and open their home screen instead. */
export const cupPath = (eventId: string) => `/cup/${eventId}`;

// ─── Running the day ──────────────────────────────────────────────────────────

export const STATUS_LABEL = { draft: 'Draft', published: 'Entries open', ongoing: 'Live', completed: 'Finished', canceled: 'Canceled' } as const;
export const STATUS_TONE = { draft: 'neutral', published: 'info', ongoing: 'success', completed: 'premium', canceled: 'danger' } as const;

export type DetailTab = 'entries' | 'play' | 'results' | 'share';

interface DayState {
  event: { status: keyof typeof STATUS_LABEL; format?: string; cancel_reason?: string | null; registration_fee?: number; start_at: string };
  registrations: { status: string; payment_status: string; checked_in_at?: string | null }[];
  matches: { winner_team_id: string | null; is_bye?: boolean }[];
  standings?: unknown[];
}

/** The one thing staff should do now, and the tab where they do it. */
export function nextStep(d: DayState, resultsPublished: boolean, now = new Date()): { title: string; hint: string; tab: DetailTab; action?: string } {
  const { event, matches } = d;
  const active = d.registrations.filter((r) => r.status !== 'canceled');
  const points = event.format === 'points_table';
  if (event.status === 'canceled') {
    const due = event.registration_fee ? d.registrations.filter((r) => r.payment_status === 'paid').length : 0;
    return { title: 'This tournament was canceled', tab: 'entries',
      hint: due ? `${due} paid. Return their fee and mark it below.` : event.cancel_reason || 'Players see this on the website.' };
  }
  if (event.status === 'draft') return { title: 'This is a draft', hint: 'Only your staff can see it.', tab: 'entries', action: 'publish' };
  if (resultsPublished) return { title: 'The results are public', hint: 'You can still correct them. To host it again, use the menu at the top.', tab: 'results', action: 'See results' };
  if (d.standings?.length && !points) return { title: 'The final is decided', hint: 'Check the winners and publish them.', tab: 'results', action: 'Publish results' };
  if (matches.length) {
    const left = matches.filter((m) => !m.winner_team_id && !m.is_bye).length;
    return { title: `${left} ${left === 1 ? 'match' : 'matches'} to play`, hint: 'Enter each result as it ends. The website bracket updates by itself.', tab: 'play', action: 'Open bracket' };
  }
  if (event.status === 'completed') return { title: 'This ended without results', hint: 'You can still publish who won.', tab: 'results', action: 'Publish results' };
  if (active.length < 2) return { title: 'Get teams to enter', hint: 'Share the link or put up the poster. Add walk-ins under Entries.', tab: 'share', action: 'Share' };
  const soon = new Date(event.start_at).getTime() - now.getTime() < 2 * 60 * 60 * 1000;
  if (!soon) return { title: `${active.length} entered`, hint: 'On the day, check teams in when they arrive.', tab: 'entries', action: 'See entries' };
  if (points) return { title: 'Check teams in and enter their points', hint: 'When the last game is over, publish the results.', tab: 'play', action: d.standings?.length ? 'Open points' : 'Enter points' };
  const here = active.filter((r) => r.checked_in_at).length;
  return here < 2
    ? { title: 'Check in the teams that are here', hint: 'Then make the bracket.', tab: 'entries', action: 'Check in' }
    : { title: `${here} of ${active.length} are here`, hint: 'When everyone has arrived, make the bracket.', tab: 'play', action: 'Make bracket' };
}

/** Quoted for spreadsheets; a leading =, +, - or @ is not run as a formula. */
export function csvCell(value: unknown) {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) && !/^\+?\d[\d\s-]*$/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

export function entriesCsv(rows: { team_name?: string | null; players?: string[]; contact_name: string | null; contact_phone: string | null;
  contact_email: string | null; source?: string; status: string; payment_status: string; checked_in_at?: string | null; created_at: string; notes: string | null }[]) {
  const head = ['Team', 'Players', 'Contact', 'Phone', 'Email', 'Entered from', 'Status', 'Payment', 'Checked in', 'Entered at', 'Note'];
  return [head, ...rows.map((r) => [r.team_name, (r.players || []).join(', '), r.contact_name, r.contact_phone, r.contact_email,
    r.source === 'walk_in' ? 'Counter' : 'Online', r.status, r.payment_status, r.checked_in_at ? 'Yes' : 'No', r.created_at, r.notes])]
    .map((row) => row.map(csvCell).join(',')).join('\r\n');
}
