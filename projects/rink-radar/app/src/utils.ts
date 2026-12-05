import type { Session, Rink, RinkHealthEntry, BruinsGame, Program, ProgramKind } from './types';

/** Single-line postal address for display and map search. */
export function rinkPostalLine(rink: Rink): string {
  return `${rink.address}, ${rink.city}, ${rink.region} ${rink.postal_code}`;
}

/** Google Maps search URL (name + address) so mobile shows a place label, not raw coordinates. */
export function rinkMapsSearchUrl(rink: Rink): string {
  const query = `${rink.name}, ${rinkPostalLine(rink)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatTimeRange(starts: string, ends: string): string {
  const fmt = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });
  return `${fmt.format(new Date(starts))} – ${fmt.format(new Date(ends))}`;
}

export function activityLabel(activity: Session['activity']): string {
  switch (activity) {
    case 'public_skate':
      return 'Public skate';
    case 'adult_hockey':
      return 'Adult hockey';
    case 'stick_puck':
      return 'Stick & puck';
    default:
      return 'Session';
  }
}

export function priceSummaryForCard(summary: string): string {
  return summary
    .replace(/\s*\(see rink\)/gi, '')
    .replace(/\s*\(see rink site\)/gi, '')
    .replace(/\s*\(see RecDesk\)/gi, '')
    .trim();
}

/** Header price on session cards (collapsed and expanded). */
export function sessionCardPriceLine(
  rinkId: string,
  summary: string,
  subtype?: string,
  amountCents?: number,
): string {
  const cleaned = priceSummaryForCard(summary);
  if (rinkId !== 'dover-arena') {
    return cleaned;
  }
  const residentMatch = cleaned.match(
    /(?:Dover resident\s+)?(adult\s+\$[\d.]+\s*\/\s*youth\s+\$[\d.]+)/i,
  );
  if (residentMatch) {
    return `${residentMatch[1].toLowerCase()}*`;
  }
  if (subtype === 'adult_stick') {
    if (amountCents != null) {
      const price =
        amountCents % 100 === 0
          ? `$${amountCents / 100}`
          : `$${(amountCents / 100).toFixed(2)}`;
      return `${price} admission`;
    }
    const amountMatch = cleaned.match(/\$[\d.]+/);
    if (amountMatch) {
      return `${amountMatch[0].replace(/\.00$/, '')} admission`;
    }
  }
  return cleaned;
}

export function sessionCardFooterNote(rinkId: string): string {
  if (rinkId === 'dover-arena') {
    return '*Dover resident pricing shown. Schedules change — confirm with the rink before you go.';
  }
  return 'Schedules change — confirm with the rink before you go.';
}

export type SessionScanBadge = {
  label: string;
  variant:
    | 'recreational'
    | 'instructional'
    | 'skate_teen'
    | 'skate_family'
    | 'skate_all_ages'
    | 'stick_adult'
    | 'stick_youth'
    | 'stick_parent'
    | 'stick_all_ages'
    | 'stick_grade_8'
    | 'stick_hs'
    | 'stick_neutral';
};

export function sessionScanBadge(
  subtype?: string,
  rawLabel?: string,
  rinkId?: string,
): SessionScanBadge | null {
  if (subtype === 'recreational') {
    return { label: 'Recreational', variant: 'recreational' };
  }
  if (subtype === 'teen_skate') {
    return { label: 'Teen fun skate', variant: 'skate_teen' };
  }
  if (subtype === 'family_skate') {
    return { label: 'Family fun skate', variant: 'skate_family' };
  }
  if (subtype === 'instructional') {
    return { label: 'Instructional', variant: 'instructional' };
  }
  if (subtype === 'youth_stick') {
    return { label: 'Youth stick', variant: 'stick_youth' };
  }
  if (subtype === 'adult_stick') {
    const label = rinkId === 'dover-arena' ? 'Adult' : 'Adult stick';
    return { label, variant: 'stick_adult' };
  }
  if (subtype === 'all_ages') {
    if (
      rinkId === 'churchill-rink-durham' &&
      rawLabel &&
      /\bFUN SKATE\b/i.test(rawLabel) &&
      /\bALL AGES\b/i.test(rawLabel)
    ) {
      return { label: 'All ages fun skate', variant: 'skate_all_ages' };
    }
    return { label: 'All ages', variant: 'stick_all_ages' };
  }
  if (subtype === 'grade_8_and_below') {
    return { label: '8th grade & below', variant: 'stick_grade_8' };
  }
  if (subtype === 'hs_and_older') {
    return { label: 'HS & older', variant: 'stick_hs' };
  }
  if (subtype === 'parent_tot') {
    return { label: 'Parent/tot', variant: 'stick_parent' };
  }
  if (subtype === 'drop_in') {
    if (rawLabel) {
      const t = rawLabel.toUpperCase();
      if (/PICK\s*-?\s*UP/.test(t)) {
        return {
          label: rinkId === 'dover-arena' ? 'Adult' : 'Adult stick',
          variant: 'stick_adult',
        };
      }
      if (/8TH\s*GRADE\s*&\s*BELOW/.test(t)) {
        return { label: '8th grade & below', variant: 'stick_grade_8' };
      }
      if (/HS\s*&\s*OLDER/.test(t)) {
        return { label: 'HS & older', variant: 'stick_hs' };
      }
      if (/ALL AGES/.test(t)) {
        return { label: 'All ages', variant: 'stick_all_ages' };
      }
    }
    return { label: 'Drop in', variant: 'stick_neutral' };
  }
  return null;
}

/** @deprecated Prefer session.stick_fee_legend from scraped data. */
export function doverStickPracticeFeesLine(): string {
  return 'Stick practice fees at Dover follow the monthly stick PDF (see session price and details).';
}

export function sessionDateInZone(startsAt: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(startsAt));
}

export type ResultsDayHeader = {
  title: string;
  relative: string | null;
};

/** @param dateIso YYYY-MM-DD in America/New_York */
export function formatResultsDayHeader(dateIso: string, todayIso: string): ResultsDayHeader {
  const anchor = new Date(`${dateIso}T12:00:00-04:00`);
  const title = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  }).format(anchor);

  const dayMs = 86400000;
  const target = new Date(`${dateIso}T12:00:00-04:00`).getTime();
  const today = new Date(`${todayIso}T12:00:00-04:00`).getTime();
  const diffDays = Math.round((target - today) / dayMs);

  let relative: string | null = null;
  if (diffDays === 0) relative = 'Today';
  else if (diffDays === 1) relative = 'Tomorrow';
  else if (diffDays > 1) relative = `In ${diffDays} days`;
  else if (diffDays === -1) relative = 'Yesterday';
  else if (diffDays < -1) relative = `${Math.abs(diffDays)} days ago`;

  return { title, relative };
}

/** @param dateIso YYYY-MM-DD in America/New_York */
export function formatSearchDateChoice(dateIso: string): string {
  const anchor = new Date(`${dateIso}T12:00:00-04:00`);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  }).format(anchor);
}

export function isUpcomingSession(session: Session, today: string, now = Date.now()): boolean {
  const date = sessionDateInZone(session.starts_at);
  if (date < today) return false;
  if (date === today) {
    return new Date(session.ends_at).getTime() >= now - 30 * 60 * 1000;
  }
  return true;
}

export type NextSessionActivity = 'public_skate' | 'adult_hockey' | 'stick_puck';

export type ScheduleCoverage = {
  dates: Set<string>;
  min: string;
  max: string;
};

/** Dates that appear in scraped data for an activity at active rinks (YYYY-MM-DD, America/New_York). */
export function buildScheduleCoverage(
  sessions: Session[],
  activity: NextSessionActivity,
  rinkIds: Iterable<string>,
): ScheduleCoverage | null {
  const allowed = new Set(rinkIds);
  const dates = new Set<string>();
  for (const s of sessions) {
    if (s.activity !== activity) continue;
    if (!allowed.has(s.rink_id)) continue;
    dates.add(sessionDateInZone(s.starts_at));
  }
  if (dates.size === 0) return null;
  const sorted = [...dates].sort();
  return { dates, min: sorted[0]!, max: sorted[sorted.length - 1]! };
}

export function findNextSession(
  sessions: Session[],
  rinkMap: Map<string, Rink>,
  userLat: number,
  userLng: number,
  radiusKm: number,
  today: string,
  activity: NextSessionActivity,
  now = Date.now(),
): Session | null {
  const candidates = sessions
    .filter((s) => s.activity === activity)
    .filter((s) => rinkMap.has(s.rink_id))
    .filter((s) => {
      const rink = rinkMap.get(s.rink_id)!;
      return haversineKm(userLat, userLng, rink.lat, rink.lng) <= radiusKm;
    })
    .filter((s) => isUpcomingSession(s, today, now))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return candidates[0] ?? null;
}

/** Add calendar days to YYYY-MM-DD (America/New_York calendar). */
export function addCalendarDaysIso(dateIso: string, days: number): string {
  const anchor = new Date(`${dateIso}T12:00:00-04:00`);
  anchor.setDate(anchor.getDate() + days);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(anchor);
}

/** Default date for the search panel: today if in coverage, else earliest scraped day. */
export function defaultSearchDateFromCoverage(
  coverage: ScheduleCoverage | null,
  todayIso: string,
): string {
  if (!coverage) return todayIso;
  if (coverage.dates.has(todayIso)) return todayIso;
  return coverage.min;
}

/** First day with an upcoming session; end is start + (windowDays - 1) calendar days. */
export function findNextSessionWindow(
  sessions: Session[],
  rinkMap: Map<string, Rink>,
  userLat: number,
  userLng: number,
  radiusKm: number,
  today: string,
  activity: NextSessionActivity,
  windowDays = 5,
  now = Date.now(),
): { startDate: string; endDate: string } | null {
  const first = findNextSession(
    sessions,
    rinkMap,
    userLat,
    userLng,
    radiusKm,
    today,
    activity,
    now,
  );
  if (!first) return null;
  const startDate = sessionDateInZone(first.starts_at);
  const endDate = addCalendarDaysIso(startDate, windowDays - 1);
  return { startDate, endDate };
}

export type SessionRow = { session: Session; rink: Rink; distance_km: number };

export function buildSessionRowsForDay(
  sessions: Session[],
  dayIso: string,
  activity: 'public_skate' | 'stick_puck',
  rinkMap: Map<string, Rink>,
  userLat: number,
  userLng: number,
  radiusKm: number,
  now = Date.now(),
): SessionRow[] {
  const todayZone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(
    new Date(),
  );
  const dayStart = new Date(`${dayIso}T00:00:00-04:00`).getTime();
  const dayEnd = new Date(`${dayIso}T23:59:59-04:00`).getTime();

  return sessions
    .filter((s) => {
      if (!rinkMap.has(s.rink_id)) return false;
      if (activity === 'public_skate' ? s.activity !== 'public_skate' : s.activity !== 'stick_puck')
        return false;
      const start = new Date(s.starts_at).getTime();
      if (start < dayStart || start > dayEnd) return false;
      if (dayIso === todayZone && new Date(s.ends_at).getTime() < now - 30 * 60 * 1000) {
        return false;
      }
      const rink = rinkMap.get(s.rink_id)!;
      return haversineKm(userLat, userLng, rink.lat, rink.lng) <= radiusKm;
    })
    .map((s) => {
      const rink = rinkMap.get(s.rink_id)!;
      const distance_km = haversineKm(userLat, userLng, rink.lat, rink.lng);
      return { session: s, rink, distance_km };
    })
    .sort((a, b) => a.session.starts_at.localeCompare(b.session.starts_at));
}

export type ProgramAudienceFilter = 'all' | 'kids' | 'adult';

export function programMatchesAudienceFilter(
  program: Program,
  filter: ProgramAudienceFilter,
): boolean {
  const audience = program.audience ?? 'adult';
  if (filter === 'all') return true;
  if (filter === 'kids') return audience === 'youth' || audience === 'family';
  return audience === 'adult' || audience === 'family';
}

export function filterProgramsForView(
  programs: Program[],
  rinkIds: Set<string>,
  audienceFilter: ProgramAudienceFilter,
): Program[] {
  return programs
    .filter((p) => rinkIds.has(p.rink_id))
    .filter((p) => programMatchesAudienceFilter(p, audienceFilter));
}

export function rinkById(rinks: Rink[], id: string): Rink | undefined {
  return rinks.find((r) => r.id === id);
}

export type RinkScheduleStatus = {
  label: string;
  variant: 'ok' | 'warn' | 'error' | 'neutral';
};

export function rinkListStatus(rink: Rink, entry: RinkHealthEntry | undefined): RinkScheduleStatus {
  const ops = rink.operations?.status;
  if (ops === 'closed_for_season') {
    return {
      label: rink.operations?.label ?? 'Closed for the season',
      variant: 'neutral',
    };
  }
  return rinkScheduleStatus(entry);
}

export function rinkScheduleStatus(entry: RinkHealthEntry | undefined): RinkScheduleStatus {
  if (!entry) return { label: 'Status unknown', variant: 'warn' };
  if (!entry.ok) return { label: 'Scrape issue', variant: 'error' };
  if (entry.session_count === 0) return { label: 'No times listed yet', variant: 'warn' };
  return { label: 'Schedule available', variant: 'ok' };
}

/** @param km distance in kilometers */
export function formatDistanceMi(km: number): string {
  const mi = km * 0.621371;
  if (mi < 10) return `${mi.toFixed(1)} mi`;
  return `${Math.round(mi)} mi`;
}

export function searchRinkNamesSummary(rinks: { name: string }[]): string {
  if (rinks.length === 0) return '';
  if (rinks.length <= 3) return rinks.map((r) => r.name).join(', ');
  return `${rinks
    .slice(0, 3)
    .map((r) => r.name)
    .join(', ')} +${rinks.length - 3} more`;
}

export function formatSessionShareText(session: Session, rink: Rink): string {
  const badge = sessionScanBadge(session.subtype, session.raw_label, rink.id);
  const typeLine = badge
    ? `${activityLabel(session.activity)} · ${badge.label}`
    : session.subtype
      ? `${activityLabel(session.activity)} · ${session.subtype.replace(/_/g, ' ')}`
      : activityLabel(session.activity);
  const dateLine = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  }).format(new Date(session.starts_at));
  const timeLine = formatTimeRange(session.starts_at, session.ends_at);
  const lines = [typeLine, `${rink.name} · ${rink.city}`, `${dateLine}, ${timeLine}`];
  if (session.price?.summary) {
    lines.push(priceSummaryForCard(session.price.summary));
  }
  return `Want to join me?\n\n${lines.join('\n')}`;
}

export type BruinsMonthGroup = {
  monthKey: string;
  monthLabel: string;
  games: BruinsGame[];
};

export function groupBruinsGamesByMonth(games: BruinsGame[]): BruinsMonthGroup[] {
  const map = new Map<string, BruinsGame[]>();
  for (const game of games) {
    const key = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      timeZone: 'America/New_York',
    })
      .format(new Date(game.starts_at))
      .slice(0, 7);
    const list = map.get(key) ?? [];
    list.push(game);
    map.set(key, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, monthGames]) => ({
      monthKey,
      monthLabel: new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'America/New_York',
      }).format(new Date(`${monthKey}-15T12:00:00-04:00`)),
      games: monthGames.sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    }));
}

export function formatBruinsGameDateTime(startsAt: string): string {
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  }).format(new Date(startsAt));
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  }).format(new Date(startsAt));
  return `${date} · ${time}`;
}

export function bruinsMatchupLabel(game: BruinsGame): string {
  return game.is_home ? `vs ${game.opponent_abbr}` : `@ ${game.opponent_abbr}`;
}

export function isBruinsGamePast(game: BruinsGame): boolean {
  if (game.game_state === 'FINAL' || game.game_state === 'OFF') return true;
  return new Date(game.starts_at).getTime() < Date.now() - 3 * 60 * 60 * 1000;
}

export type CompanionBannerTeam = 'bruins' | 'wildcats' | 'dover';

export interface CompanionGameBannerChip {
  dayLabel: string;
  text: string;
  team: CompanionBannerTeam;
}

export interface CompanionGameDayBanner {
  chips: CompanionGameBannerChip[];
}

function gameDateIsoInEt(startsAt: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(
    new Date(startsAt),
  );
}

export function formatCompanionGameTimeShort(startsAt: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/New_York',
  }).formatToParts(new Date(startsAt));
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const dayPeriod = (parts.find((p) => p.type === 'dayPeriod')?.value ?? 'PM')
    .charAt(0)
    .toLowerCase();
  if (minute === '00') return `${hour}${dayPeriod}`;
  return `${hour}:${minute}${dayPeriod}`;
}

function companionGameChipText(teamLabel: string, game: BruinsGame): string {
  return `${teamLabel} ${bruinsMatchupLabel(game)} ${formatCompanionGameTimeShort(game.starts_at)}`;
}

export function companionGameBannerAriaLabel(banner: CompanionGameDayBanner): string {
  return banner.chips.map((c) => `${c.dayLabel} ${c.text}`).join(', ');
}

/** Upcoming Bruins + UNH + Dover varsity games today and tomorrow (ET), for a single-line banner. */
export function buildCompanionGameDayBanner(
  bruinsGames: BruinsGame[] | undefined,
  wildcatsGames: BruinsGame[] | undefined,
  todayIso: string,
  doverGames?: BruinsGame[] | undefined,
): CompanionGameDayBanner | null {
  const tomorrowIso = addCalendarDaysIso(todayIso, 1);

  type Tagged = { team: CompanionBannerTeam; teamLabel: string; game: BruinsGame };
  const tag = (team: CompanionBannerTeam, teamLabel: string, game: BruinsGame): Tagged => ({
    team,
    teamLabel,
    game,
  });

  const doverLabel = (game: BruinsGame) =>
    game.squad === 'girls' ? 'Dover Girls' : 'Dover Boys';

  const upcoming: Tagged[] = [
    ...(bruinsGames ?? [])
      .filter((g) => !isBruinsGamePast(g))
      .map((g) => tag('bruins', 'Bruins', g)),
    ...(wildcatsGames ?? [])
      .filter((g) => !isBruinsGamePast(g))
      .map((g) => tag('wildcats', 'UNH', g)),
    ...(doverGames ?? [])
      .filter((g) => !isBruinsGamePast(g))
      .map((g) => tag('dover', doverLabel(g), g)),
  ];

  const forDay = (dayIso: string) =>
    upcoming
      .filter((t) => gameDateIsoInEt(t.game.starts_at) === dayIso)
      .sort((a, b) => a.game.starts_at.localeCompare(b.game.starts_at));

  const todayAll = forDay(todayIso);
  const tomorrowAll = forDay(tomorrowIso);

  if (todayAll.length === 0 && tomorrowAll.length === 0) return null;

  const chips: CompanionGameBannerChip[] = [];

  const appendDay = (label: string, listed: Tagged[]) => {
    for (const item of listed) {
      chips.push({
        dayLabel: label,
        team: item.team,
        text: companionGameChipText(item.teamLabel, item.game),
      });
    }
  };

  appendDay('Today', todayAll);
  appendDay('Tomorrow', tomorrowAll);

  return { chips };
}

export function formatBruinsTvLine(networks: string[]): string {
  if (!networks.length) return '';
  return `TV · ${networks.join(' · ')}`;
}

export function programKindLabel(kind: ProgramKind): string {
  switch (kind) {
    case 'drop_in':
      return 'Drop in';
    case 'league':
      return 'League';
    case 'skills':
      return 'Skills';
    default:
      return kind;
  }
}

export function filterProgramsByRinkIds(programs: Program[], rinkIds: Set<string>): Program[] {
  return programs.filter((p) => rinkIds.has(p.rink_id));
}

export function programTeaser(program: Program, maxLen = 100): string {
  const first = program.offerings[0];
  if (first?.schedule_text) {
    const line = `${first.label}: ${first.schedule_text}`;
    return line.length <= maxLen ? line : `${line.slice(0, maxLen - 1)}…`;
  }
  const desc = program.description.trim();
  return desc.length <= maxLen ? desc : `${desc.slice(0, maxLen - 1)}…`;
}
