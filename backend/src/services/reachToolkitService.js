import fs from 'fs';
import path from 'path';
import { getDataDir } from '../config.js';
import { logEvent } from './logger.js';
import { reachInventoryService } from './reachInventoryService.js';

export const TOOLKIT_SHEET_ID =
  process.env.REACH_TOOLKIT_SHEET_ID || '1u00NPu2fte0gXeipSSm1e1cnE5R_wrpJVGjeZHRz81s';

export const TOOLKIT_GIDS = {
  slotUtilization: '487454935',
  scoreBase: '123878462',
  localities: '96315236',
  allLiveRef: '992351121',
  rawData: '254008633',
};

const CACHE_TTL_MS = Number(process.env.TOOLKIT_CACHE_MINUTES || 15) * 60 * 1000;

function exportUrl(gid) {
  return `https://docs.google.com/spreadsheets/d/${TOOLKIT_SHEET_ID}/export?format=csv&gid=${gid}`;
}

/**
 * Parse a single CSV line handling RFC-4180 quotes and escaped quotes.
 */
function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function toNum(val) {
  if (val == null || val === '') return 0;
  const cleaned = String(val).replace(/[,%₹\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const MONTH_INDEX = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function parseSheetDateMs(str) {
  const s = String(str || '').trim();
  if (!s) return 0;
  // ISO YYYY-MM-DD or YYYY-MM
  let m = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3] || 1));
  // DD/MM/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (m) {
    const yr = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return Date.UTC(yr, Number(m[2]) - 1, Number(m[1]));
  }
  // MMM-YY or MMM YYYY (e.g. Aug-26, Aug 2026)
  m = s.match(/^([a-zA-Z]{3})[-/\s](\d{2,4})$/);
  if (m && MONTH_INDEX[m[1].toLowerCase()] != null) {
    const yr = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    return Date.UTC(yr, MONTH_INDEX[m[1].toLowerCase()], 1);
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Stream lines from a Web ReadableStream (or cached file) without loading huge strings twice.
 */
async function streamCsvLines(url, cacheFile, { force = false } = {}) {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, cacheFile);
  if (!force && fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    if (Date.now() - stat.mtimeMs < CACHE_TTL_MS && stat.size > 0) {
      return fs.createReadStream(filePath, { encoding: 'utf8' });
    }
  }

  const res = await fetch(url, {
    headers: { Accept: 'text/csv,text/plain,*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    if (fs.existsSync(filePath)) {
      return fs.createReadStream(filePath, { encoding: 'utf8' });
    }
    throw new Error(`Google Sheet export failed (HTTP ${res.status})`);
  }

  const text = await res.text();
  const headSample = text.slice(0, 600);
  if (!text || !text.includes(',') || /^\s*<!doctype|^\s*<html/i.test(headSample)) {
    // Clean up any stale/corrupt HTML cached file
    if (fs.existsSync(filePath)) {
      try {
        const existing = fs.readFileSync(filePath, 'utf8').slice(0, 400);
        if (/^\s*<!doctype|^\s*<html/i.test(existing)) fs.unlinkSync(filePath);
        else return fs.createReadStream(filePath, { encoding: 'utf8' });
      } catch { /* ignore */ }
    }
    throw new Error('Google Sheet returned HTML/login page instead of CSV (verify sharing or configure API/credentials in Bantu Settings).');
  }
  const clean = text.replace(/^\uFEFF/, '');
  try {
    fs.writeFileSync(filePath, clean, 'utf8');
  } catch (err) {
    console.warn('[ReachToolkit] Cache write warning:', err.message);
  }
  return clean;
}

async function iterateLines(source, onLine) {
  if (typeof source === 'string') {
    let start = 0;
    const len = source.length;
    for (let i = 0; i <= len; i++) {
      if (i === len || source.charCodeAt(i) === 10) {
        let end = i;
        if (end > start && source.charCodeAt(end - 1) === 13) end--;
        if (end > start) onLine(source.slice(start, end));
        start = i + 1;
      }
    }
    return;
  }

  let carry = '';
  for await (const chunk of source) {
    carry += chunk;
    let nl = carry.indexOf('\n');
    while (nl !== -1) {
      let line = carry.slice(0, nl);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (line) onLine(line);
      carry = carry.slice(nl + 1);
      nl = carry.indexOf('\n');
    }
  }
  if (carry) {
    const line = carry.endsWith('\r') ? carry.slice(0, -1) : carry;
    if (line) onLine(line);
  }
}

function headerIndexMap(headerCols) {
  const map = {};
  headerCols.forEach((h, idx) => {
    map[h.trim().toLowerCase()] = idx;
  });
  return map;
}

class ReachToolkitService {
  constructor() {
    this.cache = {
      slotUtilization: { loadedAt: 0, promise: null, data: null },
      localities: { loadedAt: 0, promise: null, data: null },
      scoreBase: { loadedAt: 0, promise: null, data: null },
      allLiveRef: { loadedAt: 0, promise: null, data: null },
      rawData: { loadedAt: 0, promise: null, data: null },
    };
  }

  isFresh(slot) {
    return Boolean(slot.data) && Date.now() - slot.loadedAt < CACHE_TTL_MS;
  }

  async loadSlotUtilization({ force = false } = {}) {
    const slot = this.cache.slotUtilization;
    if (!force && this.isFresh(slot)) return slot.data;
    if (!force && slot.promise) return slot.promise;

    slot.promise = (async () => {
      const source = await streamCsvLines(exportUrl(TOOLKIT_GIDS.slotUtilization), 'toolkit_slot_utilization.csv', { force });
      let headers = null;
      const rows = [];
      await iterateLines(source, (line) => {
        const cols = parseCsvLine(line);
        if (!headers) {
          headers = headerIndexMap(cols);
          return;
        }
        const city = cols[headers['city']] || '';
        const zone = cols[headers['zone']] || '';
        const keyword = cols[headers['keyword']] || '';
        if (!city || !zone || !keyword) return;
        rows.push({
          city,
          zone,
          zoneType: cols[headers['zone type']] || '',
          keyword,
          position: String(cols[headers['slot position']] || '1').trim(),
          totalSlots: toNum(cols[headers['total_slots']]),
          soldSlots: toNum(cols[headers['sold_slots']]),
          availableSlots: toNum(cols[headers['available_slots']]),
          slotIdentifier: cols[headers['slot_identifier']] || '',
          last365Impressions: toNum(cols[headers['last_365_days_impresions']]),
          avgMonthlyImpressions: toNum(cols[headers['avg_monthly_impressions_for_last_365_days']]),
          utilization365: cols[headers['utilization_last_365_days']] || '0.00%',
          utilizationPct: toNum(cols[headers['utilization_last_365_days']]),
          price3M: toNum(cols[headers['regular_price_3m']]),
          price6M: toNum(cols[headers['regular_price_6m']]),
        });
      });
      slot.data = rows;
      slot.loadedAt = Date.now();
      return rows;
    })();

    try {
      return await slot.promise;
    } finally {
      slot.promise = null;
    }
  }

  async loadLocalities({ force = false } = {}) {
    const slot = this.cache.localities;
    if (!force && this.isFresh(slot)) return slot.data;
    if (!force && slot.promise) return slot.promise;

    slot.promise = (async () => {
      const source = await streamCsvLines(exportUrl(TOOLKIT_GIDS.localities), 'toolkit_localities.csv', { force });
      let first = true;
      const byCityZone = new Map();
      let count = 0;
      await iterateLines(source, (line) => {
        const cols = parseCsvLine(line);
        if (first) {
          first = false;
          return;
        }
        const [city, zone, zoneType, locality] = cols;
        if (!city || !zone || !locality) return;
        const key = `${city.toLowerCase()}::${zone.toLowerCase()}`;
        if (!byCityZone.has(key)) byCityZone.set(key, { city, zone, zoneType: zoneType || '', localities: [] });
        byCityZone.get(key).localities.push(locality);
        count++;
      });
      const result = { byCityZone, count };
      slot.data = result;
      slot.loadedAt = Date.now();
      return result;
    })();

    try {
      return await slot.promise;
    } finally {
      slot.promise = null;
    }
  }

  async loadScoreBase({ force = false } = {}) {
    const slot = this.cache.scoreBase;
    if (!force && this.isFresh(slot)) return slot.data;
    if (!force && slot.promise) return slot.promise;

    slot.promise = (async () => {
      const source = await streamCsvLines(exportUrl(TOOLKIT_GIDS.scoreBase), 'toolkit_score_base.csv', { force });
      let headers = null;
      const rows = [];
      await iterateLines(source, (line) => {
        const cols = parseCsvLine(line);
        if (!headers) {
          headers = headerIndexMap(cols);
          return;
        }
        const practiceId = cols[headers['practice_id']] || '';
        const reachCity = cols[headers['reach_city']] || cols[headers['practice_city']] || '';
        if (!practiceId && !reachCity) return;
        rows.push({
          campaignId: cols[headers['campaign_id']] || '',
          practiceId,
          invoiceId: cols[headers['invoice_id']] || '',
          invoiceDate: cols[headers['invoice_date']] || '',
          practiceName: cols[headers['practice_name']] || '',
          startDate: cols[headers['campaign_start_date']] || '',
          endDate: cols[headers['campaign_end_date']] || '',
          position: String(cols[headers['ad_position']] || '').trim(),
          status: cols[headers['status']] || '',
          durationMonths: toNum(cols[headers['campaign_duration_as_mnth']]),
          daysLeft: toNum(cols[headers['days_left']]),
          reachCity,
          locality: cols[headers['locality']] || '',
          micromarket: cols[headers['micromarket']] || '',
          marketSegment: cols[headers['market_segment']] || '',
          tier: cols[headers['tier']] || '',
          zone: cols[headers['zone']] || '',
          keyword: cols[headers['keyword']] || '',
          costOfTransaction: toNum(cols[headers['cost_of_transaction']]),
          costPerMonth: toNum(cols[headers['cost_of_transaction_per_mnth']]),
          slotIdentifier: cols[headers['slot_identifier']] || '',
          utilization365: cols[headers['utilization_last_365_days']] || '',
        });
      });
      slot.data = rows;
      slot.loadedAt = Date.now();
      return rows;
    })();

    try {
      return await slot.promise;
    } finally {
      slot.promise = null;
    }
  }

  async loadAllLiveRef({ force = false } = {}) {
    const slot = this.cache.allLiveRef;
    if (!force && this.isFresh(slot)) return slot.data;
    if (!force && slot.promise) return slot.promise;

    slot.promise = (async () => {
      const source = await streamCsvLines(exportUrl(TOOLKIT_GIDS.allLiveRef), 'toolkit_all_live_ref.csv', { force });
      let headers = null;
      const rows = [];
      const practicesMap = new Map();

      await iterateLines(source, (line) => {
        const cols = parseCsvLine(line);
        if (!headers) {
          headers = headerIndexMap(cols);
          return;
        }
        const campaignId = cols[headers['campaign_id']] || '';
        const practiceId = cols[headers['practice_id']] || '';
        if (!campaignId && !practiceId) return;

        const durationMonths = toNum(cols[headers['camp_duration(in_mnth)']]);
        const costOfTransaction = toNum(cols[headers['cost_of_transaction']]);
        const costPerDay = toNum(cols[headers['cost_of_trans_perday']]);
        const practiceName = cols[headers['practice_name']] || '';
        const city = cols[headers['city']] || cols[headers['reach_city']] || '';

        const row = {
          campaignId,
          campaignType: cols[headers['campaign_type']] || '',
          practiceId,
          invoiceId: cols[headers['invoice_id']] || '',
          invoiceDate: cols[headers['invoice_date']] || '',
          practiceName,
          startDate: cols[headers['start_date']] || '',
          endDate: cols[headers['end_date']] || '',
          position: String(cols[headers['position']] || '').trim(),
          status: cols[headers['status']] || '',
          reason: cols[headers['reason']] || '',
          durationDays: toNum(cols[headers['camp_duration(in days)']]),
          durationMonths,
          daysLeft: toNum(cols[headers['days left']]),
          city,
          segment: cols[headers['segment']] || '',
          reachCity: cols[headers['reach_city']] || city,
          tier: cols[headers['tier']] || '',
          zone: cols[headers['zone']] || '',
          keyword: cols[headers['keyword']] || '',
          costOfTransaction,
          costPerMonth: durationMonths > 0 ? Math.round(costOfTransaction / durationMonths) : costOfTransaction,
          costPerDay,
          slot: cols[headers['slot']] || '',
          monthExpire: cols[headers['month_expire']] || '',
          slotIdentifier: cols[headers['slot_identifier']] || '',
        };
        rows.push(row);

        if (practiceId) {
          const existing = practicesMap.get(practiceId);
          if (existing) {
            existing.orderCount++;
          } else {
            practicesMap.set(practiceId, { practiceId, practiceName, city, orderCount: 1 });
          }
        }
      });

      const result = { rows, practices: Array.from(practicesMap.values()) };
      slot.data = result;
      slot.loadedAt = Date.now();
      return result;
    })();

    try {
      return await slot.promise;
    } finally {
      slot.promise = null;
    }
  }

  async loadRawData({ force = false } = {}) {
    const slot = this.cache.rawData;
    if (!force && this.isFresh(slot)) return slot.data;
    if (!force && slot.promise) return slot.promise;

    slot.promise = (async () => {
      const source = await streamCsvLines(exportUrl(TOOLKIT_GIDS.rawData), 'toolkit_raw_data.csv', { force });
      let headers = null;
      const keywords = [];
      const kwIdxMap = new Map();
      const months = [];
      const moIdxMap = new Map();
      const byPractice = new Map();
      const practiceMeta = new Map();
      let rowCount = 0;

      await iterateLines(source, (line) => {
        const cols = parseCsvLine(line);
        if (!headers) {
          headers = headerIndexMap(cols);
          return;
        }
        const pid = cols[headers['practice_id']] || '';
        if (!pid) return;

        const pname = cols[headers['practice_name']] || '';
        const city = cols[headers['city']] || '';
        const kw = cols[headers['keyword']] || 'General';
        const mo = cols[headers['month']] || '';
        if (!mo) return;

        let kIdx = kwIdxMap.get(kw);
        if (kIdx === undefined) {
          kIdx = keywords.length;
          keywords.push(kw);
          kwIdxMap.set(kw, kIdx);
        }
        let mIdx = moIdxMap.get(mo);
        if (mIdx === undefined) {
          mIdx = months.length;
          months.push(mo);
          moIdxMap.set(mo, mIdx);
        }

        if (!practiceMeta.has(pid)) {
          practiceMeta.set(pid, { practiceId: pid, practiceName: pname, city });
          byPractice.set(pid, []);
        }
        // Compact numeric tuple: [kIdx, mIdx, reachImpr, reachClicks, mrrBasic, mrrSpot, txns, listImpr, profImpr, rank]
        byPractice.get(pid).push([
          kIdx,
          mIdx,
          toNum(cols[headers['reach_card_impressions']]),
          toNum(cols[headers['reach_card_clicks']]),
          toNum(cols[headers['mrr_monthly_reach_basic']]),
          toNum(cols[headers['mrr_monthly_spotlight']]),
          toNum(cols[headers['txns']]),
          toNum(cols[headers['listing_impressions']]),
          toNum(cols[headers['profile_impressions']]),
          toNum(cols[headers['weighted_rank']]),
        ]);
        rowCount++;
      });

      const result = {
        keywords,
        months,
        byPractice,
        practices: Array.from(practiceMeta.values()),
        rowCount,
      };
      slot.data = result;
      slot.loadedAt = Date.now();
      return result;
    })();

    try {
      return await slot.promise;
    } finally {
      slot.promise = null;
    }
  }

  getStatus() {
    const out = { sheetId: TOOLKIT_SHEET_ID, tabs: {} };
    for (const [key, slot] of Object.entries(this.cache)) {
      let count = 0;
      if (Array.isArray(slot.data)) count = slot.data.length;
      else if (slot.data?.rows) count = slot.data.rows.length;
      else if (slot.data?.rowCount) count = slot.data.rowCount;
      else if (slot.data?.count) count = slot.data.count;
      out.tabs[key] = {
        loaded: Boolean(slot.data),
        loadedAt: slot.loadedAt ? new Date(slot.loadedAt).toISOString() : null,
        rows: count,
      };
    }
    return out;
  }

  async sync({ scope = 'all', force = true } = {}) {
    const jobs = [];
    if (scope === 'all' || scope === 'slot') {
      jobs.push(this.loadSlotUtilization({ force }), this.loadLocalities({ force }), this.loadScoreBase({ force }));
    }
    if (scope === 'all' || scope === 'orders') {
      jobs.push(this.loadAllLiveRef({ force }));
    }
    if (scope === 'all' || scope === 'roi') {
      jobs.push(this.loadRawData({ force }));
    }
    await Promise.all(jobs);
    const status = this.getStatus();
    logEvent({ type: 'info', category: 'toolkit', message: `Reach Toolkit synced (${scope})`, detail: JSON.stringify(status.tabs) });
    return { ok: true, ...status };
  }

  // ── 1. Dashboard - Order Wise Status ──────────────────────────────────────
  async getOrderWiseStatus({ practiceId = '', query = '', status = '', city = '', limit = 100 } = {}) {
    const { rows, practices } = await this.loadAllLiveRef();
    const pid = String(practiceId || '').trim();
    const q = String(query || '').trim().toLowerCase();
    const st = String(status || '').trim().toLowerCase();
    const ct = String(city || '').trim().toLowerCase();

    let filtered = rows;
    if (pid) {
      filtered = filtered.filter((r) => r.practiceId === pid);
    } else if (q) {
      filtered = filtered.filter(
        (r) =>
          r.practiceId.toLowerCase().includes(q) ||
          r.practiceName.toLowerCase().includes(q) ||
          r.invoiceId.toLowerCase().includes(q) ||
          r.campaignId.toLowerCase().includes(q) ||
          r.zone.toLowerCase().includes(q) ||
          r.keyword.toLowerCase().includes(q)
      );
    }
    if (st) filtered = filtered.filter((r) => r.status.toLowerCase() === st);
    if (ct) filtered = filtered.filter((r) => r.city.toLowerCase() === ct);

    const totalMatches = filtered.length;
    const totalSpend = filtered.reduce((acc, r) => acc + r.costOfTransaction, 0);
    const monthlyRunRate = filtered.reduce((acc, r) => acc + r.costPerMonth, 0);
    const liveCount = filtered.filter((r) => r.status.toUpperCase() === 'LIVE').length;
    const avgDaysLeft = totalMatches > 0 ? Math.round(filtered.reduce((acc, r) => acc + r.daysLeft, 0) / totalMatches) : 0;

    // Order cleanly: LIVE orders expiring soonest first, then newest invoice, then practice name
    filtered = [...filtered].sort((a, b) => {
      const aLive = String(a.status || '').toUpperCase() === 'LIVE' ? 0 : 1;
      const bLive = String(b.status || '').toUpperCase() === 'LIVE' ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      if (aLive === 0 && a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
      const dateDiff = parseSheetDateMs(b.invoiceDate || b.startDate) - parseSheetDateMs(a.invoiceDate || a.startDate);
      if (dateDiff !== 0) return dateDiff;
      return String(a.practiceName || '').localeCompare(String(b.practiceName || ''));
    });

    const firstMatch = filtered[0] || null;
    const citiesSet = new Set();
    const statusSet = new Set();
    for (const r of rows) {
      if (r.city) citiesSet.add(r.city);
      if (r.status) statusSet.add(r.status);
    }

    const sortedPractices = [...practices].sort((a, b) => String(a.practiceName || '').localeCompare(String(b.practiceName || '')));
    const matchingPractices = q
      ? sortedPractices.filter((p) => p.practiceId.includes(q) || p.practiceName.toLowerCase().includes(q)).slice(0, 12)
      : sortedPractices.slice(0, 12);

    return {
      practice: pid && firstMatch ? { practiceId: firstMatch.practiceId, practiceName: firstMatch.practiceName, city: firstMatch.city } : null,
      summary: {
        totalOrders: totalMatches,
        liveCount,
        totalSpend,
        monthlyRunRate,
        avgDaysLeft,
        datasetTotalRows: rows.length,
      },
      orders: filtered.slice(0, Math.min(Number(limit) || 100, 300)),
      filters: {
        cities: Array.from(citiesSet).sort(),
        statuses: Array.from(statusSet).sort(),
      },
      suggestedPractices: matchingPractices,
    };
  }

  // ── 2. Dashboard ROI Overall ──────────────────────────────────────────────
  async searchRoiPractices({ query = '', limit = 15 } = {}) {
    const raw = await this.loadRawData();
    const q = String(query || '').trim().toLowerCase();
    const sorted = [...raw.practices].sort((a, b) => String(a.practiceName || '').localeCompare(String(b.practiceName || '')));
    if (!q) return sorted.slice(0, limit);
    return sorted
      .filter((p) => p.practiceId.toLowerCase().includes(q) || p.practiceName.toLowerCase().includes(q) || p.city.toLowerCase().includes(q))
      .slice(0, limit);
  }

  async getRoiOverall({ practiceId = '', query = '', speciality = '' } = {}) {
    const raw = await this.loadRawData();
    let targetPid = String(practiceId || '').trim();

    if (!targetPid && query) {
      const q = String(query).trim().toLowerCase();
      const exact = raw.practices.find((p) => p.practiceId.toLowerCase() === q);
      const fuzzy = exact || raw.practices.find((p) => p.practiceName.toLowerCase().includes(q));
      if (fuzzy) targetPid = fuzzy.practiceId;
    }

    if (!targetPid) {
      // Pick default sample practice with active spend/transactions (e.g. 777457 or first available)
      targetPid = raw.byPractice.has('777457') ? '777457' : (raw.practices[0]?.practiceId || '');
    }

    const meta = raw.practices.find((p) => p.practiceId === targetPid) || null;
    const tuples = raw.byPractice.get(targetPid) || [];

    const specialitiesSet = new Set();
    const monthsSet = new Set();
    const decoded = tuples.map((t) => {
      const kw = raw.keywords[t[0]];
      const mo = raw.months[t[1]];
      specialitiesSet.add(kw);
      monthsSet.add(mo);
      return {
        speciality: kw,
        month: mo,
        reachImpr: t[2],
        reachClicks: t[3],
        mrrBasic: t[4],
        mrrSpotlight: t[5],
        txns: t[6],
        listImpr: t[7],
        profImpr: t[8],
        rank: t[9],
      };
    });

    const specFilter = String(speciality || '').trim();
    const scoped = specFilter ? decoded.filter((r) => r.speciality === specFilter) : decoded;
    const sortedMonths = Array.from(new Set(scoped.map((r) => r.month))).sort(
      (a, b) => parseSheetDateMs(a) - parseSheetDateMs(b) || String(a).localeCompare(String(b))
    );

    // Aggregate monthly series (safe division everywhere — no #DIV/0!)
    const monthlySeries = sortedMonths.map((mo) => {
      const bucket = scoped.filter((r) => r.month === mo);
      const reachSpend = bucket.reduce((s, r) => s + r.mrrBasic, 0);
      const spotlightSpend = bucket.reduce((s, r) => s + r.mrrSpotlight, 0);
      const reachImpr = bucket.reduce((s, r) => s + r.reachImpr, 0);
      const reachClicks = bucket.reduce((s, r) => s + r.reachClicks, 0);
      const txns = bucket.reduce((s, r) => s + r.txns, 0);
      const listImpr = bucket.reduce((s, r) => s + r.listImpr, 0);
      const profImpr = bucket.reduce((s, r) => s + r.profImpr, 0);
      const ranks = bucket.filter((r) => r.rank > 0).map((r) => r.rank);
      const avgRank = ranks.length > 0 ? Number((ranks.reduce((a, b) => a + b, 0) / ranks.length).toFixed(1)) : null;
      return {
        month: mo,
        reachSpend,
        spotlightSpend,
        totalSpend: reachSpend + spotlightSpend,
        reachImpr,
        reachClicks,
        ctrPct: reachImpr > 0 ? Number(((reachClicks / reachImpr) * 100).toFixed(2)) : 0,
        txns,
        listImpr,
        profImpr,
        avgRank,
      };
    });

    const totalReachSpend = monthlySeries.reduce((s, m) => s + m.reachSpend, 0);
    const totalSpotlightSpend = monthlySeries.reduce((s, m) => s + m.spotlightSpend, 0);
    const totalSpend = totalReachSpend + totalSpotlightSpend;
    const totalReachImpr = monthlySeries.reduce((s, m) => s + m.reachImpr, 0);
    const totalReachClicks = monthlySeries.reduce((s, m) => s + m.reachClicks, 0);
    const totalTxns = monthlySeries.reduce((s, m) => s + m.txns, 0);
    const totalListImpr = monthlySeries.reduce((s, m) => s + m.listImpr, 0);
    const totalProfImpr = monthlySeries.reduce((s, m) => s + m.profImpr, 0);
    const validRanks = monthlySeries.filter((m) => m.avgRank != null).map((m) => m.avgRank);
    const avgRank = validRanks.length > 0 ? Number((validRanks.reduce((a, b) => a + b, 0) / validRanks.length).toFixed(1)) : null;

    // Pre vs Active Reach month comparison (months with spend > 0 vs spend == 0)
    const activeMonths = monthlySeries.filter((m) => m.totalSpend > 0);
    const preMonths = monthlySeries.filter((m) => m.totalSpend === 0);
    const avgOf = (arr, key) => (arr.length > 0 ? arr.reduce((s, x) => s + x[key], 0) / arr.length : 0);
    const preAvgTxns = Number(avgOf(preMonths, 'txns').toFixed(1));
    const postAvgTxns = Number(avgOf(activeMonths, 'txns').toFixed(1));
    const preAvgListImpr = Math.round(avgOf(preMonths, 'listImpr'));
    const postAvgListImpr = Math.round(avgOf(activeMonths, 'listImpr'));

    // Matrix by Speciality x Metric (exact Dashboard ROI Overall grid)
    const specList = specFilter ? [specFilter] : Array.from(specialitiesSet).sort();
    const matrix = [];
    for (const sp of specList) {
      const byMo = new Map(decoded.filter((r) => r.speciality === sp).map((r) => [r.month, r]));
      const metricDefs = [
        ['Reach Spends', (r) => r?.mrrBasic ?? 0],
        ['Spotlight Spends', (r) => r?.mrrSpotlight ?? 0],
        ['Reach Card Impressions', (r) => r?.reachImpr ?? 0],
        ['Reach Card Clicks', (r) => r?.reachClicks ?? 0],
        ['Transactions', (r) => r?.txns ?? 0],
        ['Impressions (Listing)', (r) => r?.listImpr ?? 0],
        ['Impressions (Profile)', (r) => r?.profImpr ?? 0],
        ['Avg Listing Position', (r) => r?.rank ?? '—'],
      ];
      for (const [metric, getter] of metricDefs) {
        const values = {};
        for (const mo of sortedMonths) values[mo] = getter(byMo.get(mo));
        matrix.push({ speciality: sp, metric, values });
      }
    }

    return {
      practice: meta,
      specialities: Array.from(specialitiesSet).sort(),
      selectedSpeciality: specFilter,
      months: sortedMonths,
      summary: {
        totalReachSpend,
        totalSpotlightSpend,
        totalSpend,
        totalReachImpr,
        totalReachClicks,
        ctrPct: totalReachImpr > 0 ? Number(((totalReachClicks / totalReachImpr) * 100).toFixed(2)) : 0,
        totalTxns,
        costPerTxn: totalTxns > 0 ? Math.round(totalSpend / totalTxns) : 0,
        totalListImpr,
        totalProfImpr,
        avgRank,
        activeMonthsCount: activeMonths.length,
        preMonthsCount: preMonths.length,
        preAvgTxns,
        postAvgTxns,
        txnLiftPct: preAvgTxns > 0 ? Number((((postAvgTxns - preAvgTxns) / preAvgTxns) * 100).toFixed(1)) : null,
        preAvgListImpr,
        postAvgListImpr,
        imprLiftPct: preAvgListImpr > 0 ? Number((((postAvgListImpr - preAvgListImpr) / preAvgListImpr) * 100).toFixed(1)) : null,
      },
      monthlySeries,
      matrix,
      datasetTotalRows: raw.rowCount,
    };
  }

  // ── 3. Slot_History_Check ─────────────────────────────────────────────────
  async getSlotHistoryCheck({ city = '', zone = '', keyword = '', position = '' } = {}) {
    const [slots, locData, scoreRows] = await Promise.all([
      this.loadSlotUtilization(),
      this.loadLocalities(),
      this.loadScoreBase(),
    ]);

    const citiesSet = new Set();
    for (const r of slots) if (r.city) citiesSet.add(r.city);
    const cities = Array.from(citiesSet).sort();

    const activeCity = city || (cities.includes('Delhi') ? 'Delhi' : (cities[0] || ''));

    const zonesSet = new Set();
    for (const r of slots) {
      if (!activeCity || r.city.toLowerCase() === activeCity.toLowerCase()) {
        if (r.zone) zonesSet.add(r.zone);
      }
    }
    const zones = Array.from(zonesSet).sort();
    const activeZone = zone !== undefined && zone !== '' ? zone : '';

    const keywordsSet = new Set();
    const positionsSet = new Set();
    for (const r of slots) {
      if (activeCity && r.city.toLowerCase() !== activeCity.toLowerCase()) continue;
      if (activeZone && r.zone.toLowerCase() !== activeZone.toLowerCase()) continue;
      if (r.keyword) keywordsSet.add(r.keyword);
      if (r.position) positionsSet.add(r.position);
    }
    const keywords = Array.from(keywordsSet).sort();
    const positions = Array.from(positionsSet).sort((a, b) => Number(a) - Number(b));

    // Matching slot utilization rows
    const matchingSlots = slots.filter((r) => {
      if (activeCity && r.city.toLowerCase() !== activeCity.toLowerCase()) return false;
      if (activeZone && r.zone.toLowerCase() !== activeZone.toLowerCase()) return false;
      if (keyword && r.keyword.toLowerCase() !== keyword.toLowerCase()) return false;
      if (position && r.position !== String(position).trim()) return false;
      return true;
    });

    // Localities covered for activeCity + activeZone
    let localitiesCovered = [];
    if (activeCity && activeZone) {
      const entry = locData.byCityZone.get(`${activeCity.toLowerCase()}::${activeZone.toLowerCase()}`);
      if (entry) localitiesCovered = entry.localities;
    } else if (activeCity) {
      const set = new Set();
      for (const entry of locData.byCityZone.values()) {
        if (entry.city.toLowerCase() === activeCity.toLowerCase()) {
          for (const l of entry.localities) set.add(l);
        }
      }
      localitiesCovered = Array.from(set).slice(0, 120);
    }

    // Build fast lookup for sheet pricing by (city, zone, keyword, position)
    const slotPriceMap = new Map();
    for (const s of slots) {
      const k = `${s.city.toLowerCase()}::${s.zone.toLowerCase()}::${s.keyword.toLowerCase()}::${s.position}`;
      slotPriceMap.set(k, s);
    }

    // Matching Scorecard_Check rows from Score_Base (sorted newest booking first)
    const matchingHistoryRaw = scoreRows
      .filter((r) => {
        if (activeCity && r.reachCity.toLowerCase() !== activeCity.toLowerCase()) return false;
        if (activeZone && r.zone.toLowerCase() !== activeZone.toLowerCase()) return false;
        if (keyword && r.keyword.toLowerCase() !== keyword.toLowerCase()) return false;
        if (position && r.position !== String(position).trim()) return false;
        return true;
      })
      .sort((a, b) => {
        const invDiff = parseSheetDateMs(b.invoiceDate || b.startDate) - parseSheetDateMs(a.invoiceDate || a.startDate);
        if (invDiff !== 0) return invDiff;
        return parseSheetDateMs(b.endDate) - parseSheetDateMs(a.endDate);
      });

    const enrichWithSheetPrice = (r) => {
      const exactKey = `${r.reachCity.toLowerCase()}::${r.zone.toLowerCase()}::${r.keyword.toLowerCase()}::${r.position}`;
      const matchedSlot = slotPriceMap.get(exactKey) || matchingSlots[0] || null;
      const sheet3MTotal = matchedSlot?.price3M || 0;
      const sheet6MTotal = matchedSlot?.price6M || 0;
      return {
        ...r,
        sheetPrice3M: sheet3MTotal,
        sheetPrice6M: sheet6MTotal,
        sheetPrice3MPerMonth: sheet3MTotal > 0 ? Math.round(sheet3MTotal / 3) : 0,
        sheetPrice6MPerMonth: sheet6MTotal > 0 ? Math.round(sheet6MTotal / 6) : 0,
      };
    };

    const matchingHistory = matchingHistoryRaw.map(enrichWithSheetPrice);
    const recentHistory = matchingHistory.slice(0, 15);

    const primarySlot = matchingSlots[0] || null;
    const valid3M = matchingSlots.filter((s) => s.price3M > 0);
    const valid6M = matchingSlots.filter((s) => s.price6M > 0);
    const avg3M = valid3M.length > 0 ? Math.round(valid3M.reduce((sum, s) => sum + s.price3M, 0) / valid3M.length) : (primarySlot?.price3M || 0);
    const avg6M = valid6M.length > 0 ? Math.round(valid6M.reduce((sum, s) => sum + s.price6M, 0) / valid6M.length) : (primarySlot?.price6M || 0);

    const packageQuote = primarySlot
      ? {
          price3M: primarySlot.price3M,
          price3MWithTax: Math.round(primarySlot.price3M * 1.08),
          price3MPerMonth: Math.round(primarySlot.price3M / 3),
          price3MPerMonthWithTax: Math.round((primarySlot.price3M * 1.08) / 3),
          price6M: primarySlot.price6M,
          price6MWithTax: Math.round(primarySlot.price6M * 1.08),
          price6MPerMonth: Math.round(primarySlot.price6M / 6),
          price6MPerMonthWithTax: Math.round((primarySlot.price6M * 1.08) / 6),
        }
      : null;

    const soldWithPrices = recentHistory.filter((h) => h.costPerMonth > 0);
    const latestBooking = recentHistory[0] || null;
    const lastSoldSummary = {
      recentCount: recentHistory.length,
      lastSoldMonthlyPrice: latestBooking?.costPerMonth || 0,
      lastSoldDurationMonths: latestBooking?.durationMonths || 0,
      lastSoldPracticeName: latestBooking?.practiceName || '',
      lastSoldInvoiceDate: latestBooking?.invoiceDate || '',
      lastSoldStatus: latestBooking?.status || '',
      lastSoldCampaignDates: latestBooking ? `${latestBooking.startDate} → ${latestBooking.endDate}` : '',
      avgSoldMonthlyPrice: soldWithPrices.length > 0 ? Math.round(soldWithPrices.reduce((s, x) => s + x.costPerMonth, 0) / soldWithPrices.length) : 0,
      minSoldMonthlyPrice: soldWithPrices.length > 0 ? Math.min(...soldWithPrices.map((x) => x.costPerMonth)) : 0,
      maxSoldMonthlyPrice: soldWithPrices.length > 0 ? Math.max(...soldWithPrices.map((x) => x.costPerMonth)) : 0,
      sheet3MTotal: avg3M,
      sheet3MPerMonth: avg3M > 0 ? Math.round(avg3M / 3) : 0,
      sheet3MPerMonthWithTax: avg3M > 0 ? Math.round((avg3M * 1.08) / 3) : 0,
      sheet6MTotal: avg6M,
      sheet6MPerMonth: avg6M > 0 ? Math.round(avg6M / 6) : 0,
      sheet6MPerMonthWithTax: avg6M > 0 ? Math.round((avg6M * 1.08) / 6) : 0,
    };

    return {
      filters: { cities, zones, keywords, positions },
      selected: { city: activeCity, zone: activeZone, keyword, position },
      localitiesCovered,
      slotDetails: matchingSlots.slice(0, 100),
      totalMatchingSlots: matchingSlots.length,
      recentHistory,
      scorecardHistory: matchingHistory.slice(0, 100),
      totalMatchingHistory: matchingHistory.length,
      packageQuote,
      lastSoldSummary,
    };
  }

  // ── 4. Reach Slot Alerts (Upcoming Expiring, Recently Opened, Recent Inventory) ─
  async getReachAlerts({ city = '', zone = '', keyword = '', position = '', upcomingDays = 45, limit = 120 } = {}) {
    const [ordersData, utilRows] = await Promise.all([
      this.loadAllLiveRef(),
      this.loadSlotUtilization(),
    ]);
    reachInventoryService.ensureLoaded();

    const ct = String(city || '').trim().toLowerCase();
    const zn = String(zone || '').trim().toLowerCase();
    const kw = String(keyword || '').trim().toLowerCase();
    const pos = String(position || '').trim();
    const maxDays = Math.min(Math.max(Number(upcomingDays) || 45, 1), 120);
    const maxRows = Math.min(Math.max(Number(limit) || 120, 10), 250);

    // Index slotUtilization for quick enrichment by city+zone+keyword+position
    const utilMap = new Map();
    for (const u of utilRows) {
      const k = `${u.city.toLowerCase()}::${u.zone.toLowerCase()}::${u.keyword.toLowerCase()}::${u.position}`;
      utilMap.set(k, u);
    }

    const matchesFilter = (cVal, zVal, kVal, pVal) => {
      if (ct && String(cVal || '').toLowerCase() !== ct) return false;
      if (zn && !String(zVal || '').toLowerCase().includes(zn)) return false;
      if (kw && !String(kVal || '').toLowerCase().includes(kw)) return false;
      if (pos && String(pVal || '').trim() !== pos) return false;
      return true;
    };

    const allOrders = ordersData.rows || [];

    // 1) Upcoming Slots Opening Soon (LIVE orders expiring in 0..maxDays)
    const upcoming = allOrders
      .filter((r) => {
        const orderCity = r.reachCity || r.city;
        if (String(r.status || '').toUpperCase() !== 'LIVE') return false;
        if (r.daysLeft < 0 || r.daysLeft > maxDays) return false;
        return matchesFilter(orderCity, r.zone, r.keyword, r.position);
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, maxRows)
      .map((r) => {
        const c = r.reachCity || r.city;
        const util = utilMap.get(`${c.toLowerCase()}::${r.zone.toLowerCase()}::${r.keyword.toLowerCase()}::${r.position}`);
        return {
          id: `up_${r.campaignId || r.practiceId}_${r.slotIdentifier || r.zone}`,
          campaignId: r.campaignId,
          practiceId: r.practiceId,
          practiceName: r.practiceName,
          city: c,
          zone: r.zone,
          keyword: r.keyword,
          position: r.position,
          daysLeft: r.daysLeft,
          endDate: r.endDate,
          status: r.status,
          costPerMonth: r.costPerMonth,
          totalSlots: util?.totalSlots ?? 1,
          availableSlots: util?.availableSlots ?? 0,
          avgMonthlyImpressions: util?.avgMonthlyImpressions ?? 0,
          utilizationPct: util?.utilizationPct ?? 0,
          price3M: util?.price3M ?? 0,
          price6M: util?.price6M ?? 0,
          urgencyTier: r.daysLeft <= 7 ? 'critical' : r.daysLeft <= 15 ? 'high' : 'watch',
        };
      });

    // 2) Recently Opened Slots (recently expired orders + open high-demand inventory)
    const nowMs = Date.now();
    const expiredRecently = allOrders
      .map((r) => {
        const endMs = r.endDate ? Date.parse(r.endDate) : NaN;
        const daysSince = Number.isFinite(endMs)
          ? Math.max(0, Math.floor((nowMs - endMs) / 86400000))
          : (r.daysLeft < 0 ? Math.abs(r.daysLeft) : 999);
        return { ...r, daysSince };
      })
      .filter((r) => {
        const orderCity = r.reachCity || r.city;
        const isExpired = String(r.status || '').toUpperCase() === 'EXPIRED' || r.daysLeft < 0;
        if (!isExpired || r.daysSince > 60) return false;
        return matchesFilter(orderCity, r.zone, r.keyword, r.position);
      })
      .sort((a, b) => a.daysSince - b.daysSince);

    const recentlyOpened = [];
    const seenOpened = new Set();

    for (const r of expiredRecently) {
      const c = r.reachCity || r.city;
      const key = `${c.toLowerCase()}::${r.zone.toLowerCase()}::${r.keyword.toLowerCase()}::${r.position}`;
      if (seenOpened.has(key)) continue;
      const util = utilMap.get(key);
      if (!util || util.availableSlots <= 0) continue;
      seenOpened.add(key);
      recentlyOpened.push({
        id: `open_exp_${r.campaignId || r.zone}_${recentlyOpened.length}`,
        source: 'recently_expired_order',
        city: c,
        zone: r.zone,
        keyword: r.keyword,
        position: r.position,
        previousPractice: r.practiceName,
        endedDate: r.endDate,
        daysSinceEnded: r.daysSince,
        availableSlots: util.availableSlots,
        totalSlots: util.totalSlots,
        avgMonthlyImpressions: util.avgMonthlyImpressions ?? 0,
        utilizationPct: util.utilizationPct ?? 0,
        price3M: util.price3M ?? 0,
        price6M: util.price6M ?? 0,
      });
      if (recentlyOpened.length >= 40) break;
    }

    // Supplement Recently Opened with available high-impressions slots from Slot Utilization & Catalog
    const openUtil = utilRows
      .filter((u) => u.availableSlots > 0 && matchesFilter(u.city, u.zone, u.keyword, u.position))
      .sort((a, b) => b.avgMonthlyImpressions - a.avgMonthlyImpressions);

    for (const u of openUtil) {
      const key = `${u.city.toLowerCase()}::${u.zone.toLowerCase()}::${u.keyword.toLowerCase()}::${u.position}`;
      if (seenOpened.has(key)) continue;
      seenOpened.add(key);
      recentlyOpened.push({
        id: `open_util_${key}`,
        source: 'live_open_slot',
        city: u.city,
        zone: u.zone,
        keyword: u.keyword,
        position: u.position,
        previousPractice: 'Open Spotlight Pool',
        endedDate: '',
        daysSinceEnded: null,
        availableSlots: u.availableSlots,
        totalSlots: u.totalSlots,
        avgMonthlyImpressions: u.avgMonthlyImpressions,
        utilizationPct: u.utilizationPct,
        price3M: u.price3M,
        price6M: u.price6M,
      });
      if (recentlyOpened.length >= maxRows) break;
    }

    if (recentlyOpened.length < 25) {
      const catOpen = reachInventoryService.getNewlyOpenedSlots({
        city,
        zone,
        speciality: keyword,
        limit: 40,
      }).filter((r) => !pos || String(r.position) === pos);

      for (const cItem of catOpen) {
        const key = `${cItem.city.toLowerCase()}::${cItem.zone.toLowerCase()}::${cItem.speciality.toLowerCase()}::${cItem.position}`;
        if (seenOpened.has(key)) continue;
        seenOpened.add(key);
        recentlyOpened.push({
          id: cItem.slotId || `open_cat_${recentlyOpened.length}`,
          source: 'master_inventory',
          city: cItem.city,
          zone: cItem.zone,
          keyword: cItem.speciality,
          position: cItem.position,
          previousPractice: cItem.openedAtLabel || 'Newly Unlocked',
          endedDate: '',
          daysSinceEnded: null,
          availableSlots: cItem.availableSlots,
          totalSlots: cItem.totalSlots,
          avgMonthlyImpressions: cItem.monthlySearchVolume || 0,
          utilizationPct: cItem.totalSlots > 0 ? Math.round(((cItem.totalSlots - cItem.availableSlots) / cItem.totalSlots) * 100) : 0,
          price3M: cItem.price3M,
          price6M: cItem.price6M,
        });
        if (recentlyOpened.length >= maxRows) break;
      }
    }

    // 3) Recent Slot Inventories (live utilization + master catalog incl. CityInventory)
    const recentInventory = [];
    const seenInv = new Set();

    for (const u of utilRows) {
      if (!matchesFilter(u.city, u.zone, u.keyword, u.position)) continue;
      const key = `${u.city.toLowerCase()}::${u.zone.toLowerCase()}::${u.keyword.toLowerCase()}::${u.position}`;
      seenInv.add(key);
      recentInventory.push({
        id: `inv_u_${key}`,
        city: u.city,
        zone: u.zone,
        zoneType: u.zoneType || (u.zone.toLowerCase().includes('cityinventory') ? 'CityInventory' : 'Zone'),
        keyword: u.keyword,
        position: u.position,
        totalSlots: u.totalSlots,
        soldSlots: u.soldSlots,
        availableSlots: u.availableSlots,
        avgMonthlyImpressions: u.avgMonthlyImpressions,
        utilizationPct: u.utilizationPct,
        price3M: u.price3M,
        price6M: u.price6M,
        source: 'toolkit_live_sheet',
      });
      if (recentInventory.length >= maxRows) break;
    }

    if (recentInventory.length < maxRows) {
      const catRecords = reachInventoryService.searchInventory({
        city,
        zone,
        speciality: keyword,
        position,
        limit: maxRows,
      });
      for (const r of catRecords) {
        const key = `${r.city.toLowerCase()}::${r.zone.toLowerCase()}::${r.speciality.toLowerCase()}::${r.position}`;
        if (seenInv.has(key)) continue;
        seenInv.add(key);
        const sold = Math.max(0, r.totalSlots - r.availableSlots);
        recentInventory.push({
          id: `inv_c_${key}`,
          city: r.city,
          zone: r.zone,
          zoneType: r.zone.toLowerCase().endsWith('-cityinventory') ? 'CityInventory' : 'Zone',
          keyword: r.speciality,
          position: r.position,
          totalSlots: r.totalSlots,
          soldSlots: sold,
          availableSlots: r.availableSlots,
          avgMonthlyImpressions: 0,
          utilizationPct: r.totalSlots > 0 ? Math.round((sold / r.totalSlots) * 100) : 0,
          price3M: r.price3M,
          price6M: r.price6M,
          source: 'master_inventory',
        });
        if (recentInventory.length >= maxRows) break;
      }
    }

    // Build filter dropdowns from both datasets
    const citiesSet = new Set(reachInventoryService.getCities());
    for (const u of utilRows) if (u.city) citiesSet.add(u.city);

    return {
      summary: {
        upcomingCount: upcoming.length,
        critical7dCount: upcoming.filter((u) => u.daysLeft <= 7).length,
        recentlyOpenedCount: recentlyOpened.length,
        recentInventoryCount: recentInventory.length,
        availableInSnapshot: recentInventory.filter((i) => i.availableSlots > 0).length,
        soldOutInSnapshot: recentInventory.filter((i) => i.availableSlots === 0).length,
      },
      filters: {
        cities: Array.from(citiesSet).sort((a, b) => a.localeCompare(b)),
      },
      upcoming,
      recentlyOpened,
      recentInventory,
    };
  }
}

export const reachToolkitService = new ReachToolkitService();
