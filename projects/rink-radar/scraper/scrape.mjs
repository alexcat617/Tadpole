#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DateTime } from 'luxon';
import { discoverRecentPdfUrls } from './lib/discover-pdf.mjs';
import { parseDoverPdfBuffer } from './lib/dover-pdf.mjs';
import { scrapeRecDeskProgram } from './lib/recdesk.mjs';
import { scrapeChurchillCalendar } from './lib/churchill.mjs';
import { dedupeChurchillSessions } from './lib/churchill-shared.mjs';
import {
  churchillRowMatchesFilter,
  scrapeChurchillRssFeed,
} from './lib/churchill-rss.mjs';
import { scrapeBruinsSchedule } from './lib/bruins-schedule.mjs';
import { scrapeWildcatsSchedule } from './lib/wildcats-schedule.mjs';
import { scrapeDoverVarsitySchedule } from './lib/dover-varsity-schedule.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const rinksPath = path.join(root, 'data', 'rinks.json');
const outPath = path.join(root, 'data', 'sessions.generated.json');
const publicOut = path.join(root, 'app', 'public', 'data', 'sessions.generated.json');
const publicRinks = path.join(root, 'app', 'public', 'data', 'rinks.json');
const publicHealth = path.join(root, 'app', 'public', 'data', 'health.json');
const bruinsOut = path.join(root, 'data', 'bruins-schedule.json');
const publicBruinsOut = path.join(root, 'app', 'public', 'data', 'bruins-schedule.json');
const wildcatsOut = path.join(root, 'data', 'wildcats-schedule.json');
const publicWildcatsOut = path.join(root, 'app', 'public', 'data', 'wildcats-schedule.json');
const doverVarsityOut = path.join(root, 'data', 'dover-varsity-schedule.json');
const publicDoverVarsityOut = path.join(root, 'app', 'public', 'data', 'dover-varsity-schedule.json');

const registry = JSON.parse(fs.readFileSync(rinksPath, 'utf8'));
const fetchedAt = DateTime.now().setZone('America/New_York').toISO();
const health = { generated_at: fetchedAt, rinks: {} };

function loadPreviousSessions() {
  try {
    const prev = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    return Array.isArray(prev.sessions) ? prev.sessions : [];
  } catch {
    return [];
  }
}

const previousSessions = loadPreviousSessions();

function previousSessionsForRink(rinkId) {
  return previousSessions.filter((s) => s.rink_id === rinkId);
}

function retainPreviousSessionsForRink(rinkId, errorMessage) {
  const kept = previousSessionsForRink(rinkId);
  for (const session of kept) {
    output.sessions.push({ ...session, fetched_at: fetchedAt });
  }
  health.rinks[rinkId] = {
    ok: false,
    error: errorMessage,
    session_count: kept.length,
    retained_previous: kept.length > 0,
  };
  if (kept.length > 0) {
    console.warn(`[${rinkId}] retaining ${kept.length} previous session(s): ${errorMessage}`);
  }
}

function retainIfEmptyScrape(rinkId, newCount, sourceHint) {
  if (newCount > 0) return false;
  const kept = previousSessionsForRink(rinkId);
  if (kept.length === 0) return false;
  for (const session of kept) {
    output.sessions.push({ ...session, fetched_at: fetchedAt });
  }
  health.rinks[rinkId] = {
    ok: true,
    session_count: kept.length,
    retained_previous: true,
    warning: sourceHint,
  };
  console.warn(`[${rinkId}] scrape returned 0; kept ${kept.length} previous session(s)`);
  return true;
}

/** @type {import('../data/sessions.example.json')} */
const output = {
  generated_at: fetchedAt,
  region_label: registry.region.label,
  sessions: [],
};

function sessionId(rinkId, startsAt, activity, subtype) {
  const slug = startsAt.replace(/[:.]/g, '');
  return `${rinkId}-${slug}-${activity}-${subtype ?? 'x'}`;
}

function addSessions(rinkId, sourceUrl, rows, price) {
  for (const row of rows) {
    output.sessions.push({
      id: sessionId(rinkId, row.starts_at, row.activity, row.subtype),
      rink_id: rinkId,
      activity: row.activity,
      subtype: row.subtype,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      price: row.price ?? price,
      raw_label: row.raw_label,
      source_url: row.source_url ?? sourceUrl,
      fetched_at: fetchedAt,
      confidence: row.confidence ?? 'high',
    });
  }
}

/** Fallback when a stick PDF has no parseable fee legend. */
const DOVER_STICK_PRICE_BY_SUBTYPE = {
  adult_stick: {
    summary: 'Adult stick $12',
    amount_cents: 1200,
    currency: 'USD',
    is_free: false,
  },
  youth_stick: {
    summary: 'Youth stick $8',
    amount_cents: 800,
    currency: 'USD',
    is_free: false,
  },
  parent_tot: {
    summary: 'Parent/tot $8 per skater',
    amount_cents: 800,
    currency: 'USD',
    is_free: false,
  },
};

function addDoverStickSessions(rinkId, defaultSourceUrl, rows) {
  for (const row of rows) {
    const price =
      row.price ??
      DOVER_STICK_PRICE_BY_SUBTYPE[row.subtype] ??
      DOVER_STICK_PRICE_BY_SUBTYPE.adult_stick;
    output.sessions.push({
      id: sessionId(rinkId, row.starts_at, row.activity, row.subtype),
      rink_id: rinkId,
      activity: row.activity,
      subtype: row.subtype,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      price,
      raw_label: row.raw_label,
      source_url: row.source_url ?? defaultSourceUrl,
      fetched_at: fetchedAt,
      confidence: row.confidence ?? 'high',
      ...(row.stick_fee_legend ? { stick_fee_legend: row.stick_fee_legend } : {}),
    });
  }
}

async function fetchPdfBuffer(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'RinkRadar/1.0 (+https://github.com/alexcat617/Tadpole)' },
  });
  if (!res.ok) throw new Error(`PDF fetch ${url}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** @param {Array<{ starts_at: string; activity: string; subtype?: string }>} rows */
function dedupeDoverRows(rows) {
  const byKey = new Map();
  for (const row of rows) {
    const key = `${row.starts_at}|${row.activity}|${row.subtype ?? ''}`;
    byKey.set(key, row);
  }
  return [...byKey.values()];
}

/** @param {string[]} pdfUrls @param {'public' | 'stick'} kind */
async function parseDoverPdfs(pdfUrls, kind) {
  const merged = [];
  for (const url of pdfUrls) {
    const buf = await fetchPdfBuffer(url);
    const rows = await parseDoverPdfBuffer(buf, kind);
    for (const row of rows) {
      merged.push({ ...row, source_url: url });
    }
  }
  return dedupeDoverRows(merged);
}

async function scrapeDover(rink) {
  const publicPage = rink.schedule_sources.find(
    (s) => s.url.includes('public-skate') && s.kind === 'html',
  );
  const stickPage = rink.schedule_sources.find(
    (s) => s.url.includes('stick-practice') && s.kind === 'html',
  );

  const publicPdfs = await discoverRecentPdfUrls(
    publicPage.url,
    /Ps-|PS-Schedule|public.skate/i,
    2,
  );
  const stickPdfs = await discoverRecentPdfUrls(stickPage.url, /Stick-|stick/i, 2);

  const publicRows = await parseDoverPdfs(publicPdfs, 'public');
  const stickRows = await parseDoverPdfs(stickPdfs, 'stick');

  const publicPrice = {
    summary: 'Dover resident adult $9 / youth $7 (see rink)',
    amount_cents: 900,
    currency: 'USD',
    is_free: false,
  };
  const publicSource = publicPdfs[0];
  const stickSource = stickPdfs[0];
  addSessions(rink.id, publicSource, publicRows, publicPrice);
  addDoverStickSessions(rink.id, stickSource, stickRows);

  health.rinks[rink.id] = {
    ok: true,
    public_pdf: publicSource,
    public_pdfs: publicPdfs,
    stick_pdf: stickSource,
    stick_pdfs: stickPdfs,
    session_count: publicRows.length + stickRows.length,
  };
}

async function scrapeRochester(rink) {
  const src = rink.schedule_sources.find((s) => s.kind === 'recdesk');
  if (!src) throw new Error('No RecDesk source');
  const rows = await scrapeRecDeskProgram(src.url, rink.id);
  output.sessions.push(...rows.map((r) => ({
    ...r,
    id: sessionId(rink.id, r.starts_at, r.activity, r.subtype),
    fetched_at: fetchedAt,
  })));
  health.rinks[rink.id] = { ok: true, session_count: rows.length };
}

/** Flat fees from churchillrink.org/publicskating and the public hockey sessions page. */
const CHURCHILL_PRICES = {
  public_skate: {
    summary: 'adult $9 / youth $7',
    amount_cents: 900,
    currency: 'USD',
    is_free: false,
  },
  stick_puck: {
    summary: '$10 admission',
    amount_cents: 1000,
    currency: 'USD',
    is_free: false,
  },
  adult_pickup: {
    summary: '$12 admission',
    amount_cents: 1200,
    currency: 'USD',
    is_free: false,
  },
};

function churchillPrice(row) {
  if (row.activity === 'public_skate') return CHURCHILL_PRICES.public_skate;
  if (/pick\s*-?\s*up/i.test(row.raw_label ?? '')) return CHURCHILL_PRICES.adult_pickup;
  if (row.activity === 'stick_puck') return CHURCHILL_PRICES.stick_puck;
  return undefined;
}

async function scrapeChurchill(rink) {
  const feedUrl = rink.churchill_rss_feed;
  let rows = [];
  if (feedUrl) {
    try {
      rows.push(...(await scrapeChurchillRssFeed(feedUrl, rink.id)));
    } catch (err) {
      console.warn(`[${rink.id}] RSS failed:`, err?.message ?? err);
    }
  }

  const calendarUrl =
    rink.schedule_sources?.find((s) => s.kind === 'html')?.url ??
    rink.schedule_sources?.[0]?.url;
  let calendarError = null;
  let calendarSessionCount = 0;
  if (calendarUrl) {
    try {
      const calendarRows = await scrapeChurchillCalendar(calendarUrl, rink.id);
      calendarSessionCount = calendarRows.length;
      rows = dedupeChurchillSessions([...rows, ...calendarRows]);
    } catch (err) {
      calendarError = String(err?.message ?? err);
      console.warn(`[${rink.id}] calendar HTML failed:`, calendarError);
    }
  }

  let count = 0;
  for (const src of rink.schedule_sources) {
    const activity = src.activity_hints.includes('public_skate')
      ? 'public_skate'
      : src.activity_hints.includes('stick_puck')
        ? 'stick_puck'
        : 'adult_hockey';
    const filtered = feedUrl
      ? rows.filter((row) => churchillRowMatchesFilter(row, activity))
      : rows.filter((row) => row.source_url === src.url);
    const withDisplayUrl = filtered.map((row) => ({
      ...row,
      price: row.price ?? churchillPrice(row),
      source_url:
        row.source_url && !row.source_url.includes('event_rss_feed')
          ? row.source_url
          : src.url,
    }));
    addSessions(rink.id, src.url, withDisplayUrl);
    count += filtered.length;
  }

  if (retainIfEmptyScrape(rink.id, count, 'RSS/HTML returned 0 sessions')) {
    return;
  }

  health.rinks[rink.id] = {
    ok: true,
    session_count: count,
    ...(feedUrl ? { rss_feed: feedUrl } : {}),
    ...(calendarError
      ? {
          calendar_error: calendarError,
          warning:
            'Churchill calendar HTML unavailable; schedule may be incomplete (RSS-only subset).',
        }
      : { calendar_session_count: calendarSessionCount }),
  };
}

const active = registry.rinks.filter((r) => r.status === 'pilot' || r.status === 'active');

for (const rink of active) {
  try {
    if (rink.adapter === 'dover-pdf') await scrapeDover(rink);
    else if (rink.adapter === 'recdesk') await scrapeRochester(rink);
    else if (rink.adapter === 'sportsengine') await scrapeChurchill(rink);
    else {
      health.rinks[rink.id] = { ok: false, error: 'No scraper for adapter' };
    }
  } catch (err) {
    retainPreviousSessionsForRink(rink.id, String(err?.message ?? err));
    console.error(`[${rink.id}]`, err);
  }
}

output.sessions.sort((a, b) => a.starts_at.localeCompare(b.starts_at));

fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
fs.mkdirSync(path.dirname(publicOut), { recursive: true });
fs.writeFileSync(publicOut, JSON.stringify(output, null, 2));
fs.writeFileSync(publicRinks, JSON.stringify(registry, null, 2));
fs.writeFileSync(path.join(root, 'data', 'health.json'), JSON.stringify(health, null, 2));
fs.writeFileSync(publicHealth, JSON.stringify(health, null, 2));

const bruinsSchedule = await scrapeBruinsSchedule(bruinsOut, fs.readFileSync);
fs.writeFileSync(bruinsOut, JSON.stringify(bruinsSchedule, null, 2));
fs.writeFileSync(publicBruinsOut, JSON.stringify(bruinsSchedule, null, 2));

const wildcatsSchedule = await scrapeWildcatsSchedule(wildcatsOut, fs.readFileSync);
fs.writeFileSync(wildcatsOut, JSON.stringify(wildcatsSchedule, null, 2));
fs.writeFileSync(publicWildcatsOut, JSON.stringify(wildcatsSchedule, null, 2));

const doverVarsitySchedule = await scrapeDoverVarsitySchedule(doverVarsityOut, fs.readFileSync);
fs.writeFileSync(doverVarsityOut, JSON.stringify(doverVarsitySchedule, null, 2));
fs.writeFileSync(publicDoverVarsityOut, JSON.stringify(doverVarsitySchedule, null, 2));

console.log(`Wrote ${output.sessions.length} sessions to ${outPath}`);
console.log(`Wrote ${bruinsSchedule.games?.length ?? 0} Bruins games to ${bruinsOut}`);
console.log(`Wrote ${wildcatsSchedule.games?.length ?? 0} UNH games to ${wildcatsOut}`);
const doverBoys = doverVarsitySchedule.squads?.boys?.games?.length ?? 0;
const doverGirls = doverVarsitySchedule.squads?.girls?.games?.length ?? 0;
console.log(
  `Wrote ${doverVarsitySchedule.games?.length ?? 0} Dover varsity games (${doverBoys} boys, ${doverGirls} girls) to ${doverVarsityOut}`,
);
