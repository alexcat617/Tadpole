import { Agent } from 'undici';
import { DateTime } from 'luxon';

/** Identifiable per scraping policy; also used in a browser-compatible form for WAF retries. */
export const CHURCHILL_USER_AGENT =
  'Mozilla/5.0 (compatible; RinkRadar/1.0; +https://github.com/alexcat617/Tadpole)';

const INSECURE_DISPATCHER = new Agent({ connect: { rejectUnauthorized: false } });

/** @typedef {{ headers: Record<string, string>, dispatcher?: import('undici').Agent }} ChurchillFetchProfile */

/** @returns {ChurchillFetchProfile[]} */
export function churchillHtmlFetchProfiles() {
  const base = new URL('https://www.churchillrink.org/');
  return [
    {
      headers: {
        'User-Agent': CHURCHILL_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    {
      dispatcher: INSECURE_DISPATCHER,
      headers: {
        'User-Agent': CHURCHILL_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    {
      dispatcher: INSECURE_DISPATCHER,
      headers: {
        'User-Agent': CHURCHILL_USER_AGENT,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: base.href,
        'Cache-Control': 'no-cache',
      },
    },
  ];
}

/**
 * @param {string} url
 * @returns {Promise<string>}
 */
export async function fetchChurchillHtml(url) {
  return fetchChurchillHtmlFirstOk([url]);
}

/**
 * SportsEngine sometimes blocks `/page/show/...` from datacenter IPs (403) while
 * `/event/change_month/...` calendar routes still work.
 * @param {string} schedulePageUrl
 */
export async function fetchChurchillCalendarHtml(schedulePageUrl) {
  const urls = [
    schedulePageUrl,
    ...churchillCalendarFallbackUrls(schedulePageUrl),
  ];
  return fetchChurchillHtmlFirstOk(urls, looksLikeChurchillCalendarHtml);
}

/**
 * @param {string} schedulePageUrl
 * @returns {string[]}
 */
export function churchillCalendarFallbackUrls(schedulePageUrl) {
  const slugMatch = schedulePageUrl.match(/\/page\/show\/([^?#]+)/i);
  if (!slugMatch) return [];
  const slug = slugMatch[1];
  const calId = slug.match(/^(\d+)/)?.[1];
  const now = DateTime.now().setZone('America/New_York');
  const urls = [];
  for (const offset of [0, 1]) {
    const dt = now.plus({ months: offset });
    urls.push(
      `https://www.churchillrink.org/event/change_month/${slug}?month=${dt.month}&year=${dt.year}`,
    );
    if (calId) {
      urls.push(`https://www.churchillrink.org/event/${calId}/${dt.year}/${dt.month}/1`);
    }
  }
  return urls;
}

/** @param {string} html */
function looksLikeChurchillCalendarHtml(html) {
  return /vcalendar|vevent scheduled/i.test(html);
}

/**
 * @param {string[]} urls
 * @param {(html: string) => boolean} [validateHtml]
 */
async function fetchChurchillHtmlFirstOk(urls, validateHtml) {
  const profiles = churchillHtmlFetchProfiles();
  let lastError = null;

  for (const url of urls) {
    for (let i = 0; i < profiles.length; i += 1) {
      try {
        const html = await fetchText(url, profiles[i]);
        if (validateHtml && !validateHtml(html)) {
          lastError = new Error('Churchill fetch returned non-calendar HTML');
          continue;
        }
        if (url !== urls[0]) {
          console.warn(`[churchill-rink-durham] loaded calendar via fallback URL ${url}`);
        }
        return html;
      } catch (err) {
        lastError = err;
        const status = httpStatusFromError(err);
        const code = err?.cause?.code ?? err?.code;
        const tlsIssue =
          code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' || /certificate/i.test(String(err?.message));
        const retryable = tlsIssue || status === 403 || status === 429;
        if (retryable && i < profiles.length - 1) {
          const reason = status ? `HTTP ${status}` : code ?? 'TLS';
          console.warn(
            `[churchill-rink-durham] fetch failed (${reason}); retrying HTML with alternate client profile`,
          );
          continue;
        }
      }
    }
  }

  throw lastError ?? new Error('Churchill fetch failed');
}

/** @param {unknown} err */
function httpStatusFromError(err) {
  const msg = String(err?.message ?? '');
  const m = msg.match(/Churchill fetch failed: (\d{3})/);
  return m ? Number(m[1]) : null;
}

/** @param {string} url @param {ChurchillFetchProfile} profile */
async function fetchText(url, profile) {
  /** @type {RequestInit & { dispatcher?: import('undici').Agent }} */
  const init = { headers: profile.headers };
  if (profile.dispatcher) init.dispatcher = profile.dispatcher;
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`Churchill fetch failed: ${res.status}`);
  return res.text();
}

/**
 * @param {string} html
 * @param {string} pageUrl
 */
export function discoverChurchillOverflowDayUrls(html, pageUrl) {
  const base = new URL(pageUrl);
  const urls = new Set();
  for (const m of html.matchAll(/href="(\/event\/\d+\/\d{4}\/\d{1,2}\/\d{1,2})"[^>]*>\s*\d+\s+more events/gi)) {
    urls.add(new URL(m[1], base).href);
  }
  return [...urls];
}