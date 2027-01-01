import db from '../db/db.js';
import { reachToolkitService } from './reachToolkitService.js';
import { getBantuSettingsInternal } from './bantuSettingsService.js';

function parseDateSafe(str) {
  if (!str) return null;
  const s = String(str).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const yr = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(Date.UTC(yr, Number(m[2]) - 1, Number(m[1])));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Exact UFR Logic:
 *   - End date in current month (M0)  -> "UFR"
 *   - End date in next month (M+1)    -> "Upcoming UFR"
 *   - End date beyond next month      -> "Non-UFR"
 *   - End date before today           -> "Expired"
 */
export function classifyUfr(endDateStr, now = new Date()) {
  const end = parseDateSafe(endDateStr);
  if (!end) return { bucket: 'Unknown', daysToExpiry: null, monthKey: '' };

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const endUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const daysToExpiry = Math.round((endUtc - todayUtc) / 86400000);
  const monthDiff =
    (end.getUTCFullYear() - now.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - now.getUTCMonth());
  const monthKey = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}`;

  if (daysToExpiry < 0) return { bucket: 'Expired', daysToExpiry, monthKey };
  if (monthDiff === 0) return { bucket: 'UFR', daysToExpiry, monthKey };
  if (monthDiff === 1) return { bucket: 'Upcoming UFR', daysToExpiry, monthKey };
  return { bucket: 'Non-UFR', daysToExpiry, monthKey };
}

/**
 * Exact 15-day SOP Eligibility Check:
 *   - Applies ONLY to Reach / Reach Spotlight / Spotlight opportunities.
 *   - Prime is exempt (always eligible).
 *   - Existing opportunity in Demo Done / Demo Completed / Follow-up / Prospecting
 *     within sop_days (default 15) -> BLOCKED with existing stage, created date, created by & days remaining.
 *   - Closed Won / Closed Lost -> allowed.
 *   - Never create duplicate active opportunities.
 */
export function normalizeClinicName(s = '') {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(dr\.?|doctor|clinic|hospital|centre|center|the|and|&)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function clinicNamesMatch(a = '', b = '') {
  const na = normalizeClinicName(a);
  const nb = normalizeClinicName(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(na.split(' ').filter((w) => w.length >= 2));
  const tb = new Set(nb.split(' ').filter((w) => w.length >= 2));
  if (ta.size === 0 || tb.size === 0) return false;
  let overlap = 0;
  for (const w of ta) if (tb.has(w)) overlap++;
  const ratio = overlap / Math.min(ta.size, tb.size);
  return ratio >= 0.7;
}

export function checkSopEligibility({ fabId = '', clinicName = '', product = 'Reach Spotlight' }) {
  const settings = getBantuSettingsInternal();
  const sopDays = Number(settings.sop_days) || 15;
  const prodLower = String(product || '').toLowerCase();

  if (prodLower.includes('prime') || !/(reach|spotlight)/.test(prodLower)) {
    return {
      eligible: true,
      reason: prodLower.includes('prime')
        ? 'Prime is exempt from Reach 15-day SOP.'
        : `Product "${product}" is outside Reach/Spotlight SOP scope.`,
      daysRemaining: 0,
      sopDays,
      existingStage: '',
      existingCreatedDate: '',
      existingCreatedBy: '',
    };
  }

  let existing = null;
  if (fabId) {
    existing = db
      .prepare('SELECT * FROM opportunities WHERE fab_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(String(fabId).trim());
  }
  if (!existing && clinicName) {
    const candidates = db
      .prepare('SELECT * FROM opportunities ORDER BY created_at DESC LIMIT 200')
      .all();
    existing = candidates.find((c) => clinicNamesMatch(c.clinic_name, clinicName)) || null;
  }

  if (!existing) {
    return {
      eligible: true,
      reason: 'No prior opportunity found.',
      daysRemaining: 0,
      sopDays,
      existingStage: '',
      existingCreatedDate: '',
      existingCreatedBy: '',
      lastOpportunity: null,
    };
  }

  const existingStage = existing.stage || '';
  const existingCreatedDate = existing.created_at || '';
  const existingCreatedBy = existing.created_by || existing.owner_name || 'Unknown';
  const stageLower = existingStage.toLowerCase();

  if (stageLower.includes('closed')) {
    return {
      eligible: true,
      reason: `Prior opportunity is ${existingStage} (closed allowed).`,
      daysRemaining: 0,
      sopDays,
      existingStage,
      existingCreatedDate,
      existingCreatedBy,
      lastOpportunity: existing,
    };
  }

  const blockedStages = ['demo done', 'demo completed', 'follow-up', 'followup', 'prospecting'];
  const isBlockedStage = blockedStages.some((s) => stageLower.includes(s));
  if (!isBlockedStage) {
    return {
      eligible: true,
      reason: `Prior stage "${existingStage}" does not trigger SOP hold.`,
      daysRemaining: 0,
      sopDays,
      existingStage,
      existingCreatedDate,
      existingCreatedBy,
      lastOpportunity: existing,
    };
  }

  const created = parseDateSafe(existingCreatedDate);
  if (!created) {
    return {
      eligible: true,
      reason: 'Prior opportunity date missing.',
      daysRemaining: 0,
      sopDays,
      existingStage,
      existingCreatedDate,
      existingCreatedBy,
      lastOpportunity: existing,
    };
  }

  const elapsedDays = Math.floor((Date.now() - created.getTime()) / 86400000);
  if (elapsedDays < sopDays) {
    const remaining = sopDays - elapsedDays;
    return {
      eligible: false,
      reason: `SOP Hold: "${existingStage}" created ${existingCreatedDate.slice(0, 10)} by ${existingCreatedBy} (${elapsedDays}d ago). ${remaining} day(s) remaining to complete ${sopDays}d.`,
      daysRemaining: remaining,
      sopDays,
      existingStage,
      existingCreatedDate,
      existingCreatedBy,
      lastOpportunity: existing,
    };
  }

  return {
    eligible: true,
    reason: `SOP window passed (${elapsedDays}d >= ${sopDays}d).`,
    daysRemaining: 0,
    sopDays,
    existingStage,
    existingCreatedDate,
    existingCreatedBy,
    lastOpportunity: existing,
  };
}

export async function getUfrDashboard({ city = '', zone = '', keyword = '', position = '', bucket = '', month = '', limit = 150 } = {}) {
  const settings = getBantuSettingsInternal();
  const coolingDays = Number(settings.cooling_days) || 5;
  const now = new Date();
  let rows = [];
  let source = 'live_sheet';
  let loadError = null;

  try {
    const live = await reachToolkitService.loadAllLiveRef();
    rows = live.rows || [];
  } catch (err) {
    loadError = err.message;
    source = 'unavailable';
  }

  const summary = { ufr: 0, upcomingUfr: 0, nonUfr: 0, expired: 0, mrrAtRisk: 0, upcomingMrr: 0 };
  const enriched = [];

  for (const r of rows) {
    const cls = classifyUfr(r.endDate, now);
    const alertBucket =
      cls.daysToExpiry != null && cls.daysToExpiry >= 0
        ? cls.daysToExpiry <= 1 ? 'T-1'
          : cls.daysToExpiry <= 5 ? 'T-5'
            : cls.daysToExpiry <= 7 ? 'T-7'
              : cls.daysToExpiry <= 15 ? 'T-15'
                : cls.daysToExpiry <= 30 ? 'T-30' : ''
        : '';
    const endDate = parseDateSafe(r.endDate);
    const openAfterCooling = endDate
      ? new Date(endDate.getTime() + coolingDays * 86400000).toISOString().slice(0, 10)
      : '';

    if (cls.bucket === 'UFR') { summary.ufr++; summary.mrrAtRisk += r.costPerMonth || 0; }
    else if (cls.bucket === 'Upcoming UFR') { summary.upcomingUfr++; summary.upcomingMrr += r.costPerMonth || 0; }
    else if (cls.bucket === 'Non-UFR') summary.nonUfr++;
    else if (cls.bucket === 'Expired') summary.expired++;

    if (city && r.city.toLowerCase() !== city.toLowerCase()) continue;
    if (zone && !r.zone.toLowerCase().includes(zone.toLowerCase())) continue;
    if (keyword && !r.keyword.toLowerCase().includes(keyword.toLowerCase())) continue;
    if (position && String(r.position) !== String(position)) continue;
    if (bucket && cls.bucket.toLowerCase() !== bucket.toLowerCase()) continue;
    if (month && cls.monthKey !== month) continue;

    // Last CRM touch if exists
    const lastOpp = r.practiceId
      ? db.prepare('SELECT stage, owner_name, updated_at FROM opportunities WHERE fab_id = ? ORDER BY updated_at DESC LIMIT 1').get(r.practiceId)
      : null;

    enriched.push({
      fabId: r.practiceId,
      campaignId: r.campaignId,
      clinicName: r.practiceName,
      city: r.city,
      zone: r.zone,
      keyword: r.keyword,
      position: r.position,
      startDate: r.startDate,
      endDate: r.endDate,
      mrr: r.costPerMonth || 0,
      contractValue: r.costOfTransaction || 0,
      status: r.status,
      ufrBucket: cls.bucket,
      daysToExpiry: cls.daysToExpiry,
      monthKey: cls.monthKey,
      alertTag: alertBucket,
      openAfterCooling,
      coolingDays,
      lastOppStage: lastOpp?.stage || '',
      warrior: lastOpp?.owner_name || '',
    });
  }

  enriched.sort((a, b) => (a.daysToExpiry ?? 9999) - (b.daysToExpiry ?? 9999));

  return {
    source,
    loadError,
    coolingDays,
    summary,
    items: enriched.slice(0, Math.min(Number(limit) || 150, 400)),
    totalMatched: enriched.length,
  };
}

/**
 * ROI One Side — single-screen instant lookup by City + Zone + Keyword + Position.
 * Uses strictly real data from Reach Toolkit / Slot Utilization / ALL LIVE REF.
 */
export async function getRoiOneSide({ city = '', zone = '', keyword = '', position = '1' } = {}) {
  if (!city || !zone || !keyword) {
    throw new Error('city, zone, and keyword are required for ROI One Side.');
  }

  const c = city.trim().toLowerCase();
  const z = zone.trim().toLowerCase();
  const k = keyword.trim().toLowerCase();
  const p = String(position || '1').trim();

  let slotRows = [];
  let liveRows = [];
  const errors = [];

  try {
    slotRows = await reachToolkitService.loadSlotUtilization();
  } catch (err) {
    errors.push(`Slot Utilization: ${err.message}`);
  }
  try {
    const live = await reachToolkitService.loadAllLiveRef();
    liveRows = live.rows || [];
  } catch (err) {
    errors.push(`ALL LIVE REF: ${err.message}`);
  }

  const matchSlot = slotRows.find(
    (s) =>
      s.city.toLowerCase() === c &&
      s.zone.toLowerCase().includes(z) &&
      s.keyword.toLowerCase().includes(k) &&
      String(s.position).trim() === p
  ) || slotRows.find(
    (s) => s.city.toLowerCase() === c && s.keyword.toLowerCase().includes(k) && String(s.position).trim() === p
  );

  const competitors = liveRows.filter(
    (r) =>
      r.city.toLowerCase() === c &&
      r.zone.toLowerCase().includes(z) &&
      r.keyword.toLowerCase().includes(k) &&
      String(r.position).trim() === p
  ).slice(0, 10);

  const activeBlock = db
    .prepare("SELECT * FROM slot_blocks WHERE lower(city)=? AND lower(zone) LIKE ? AND lower(keyword) LIKE ? AND position=? AND status='blocked' LIMIT 1")
    .get(c, `%${z}%`, `%${k}%`, p);

  const settings = getBantuSettingsInternal();
  const coolingDays = Number(settings.cooling_days) || 5;
  const price3M = matchSlot?.price3M || 0;
  const monthlyMrr = price3M > 0 ? Math.round(price3M / 3) : (competitors[0]?.costPerMonth || 0);
  const avgMonthlyImpressions = matchSlot?.avgMonthlyImpressions || 0;

  // Transparent benchmark ratios clearly flagged as modeled estimates from real impressions
  const estimatedCtr = p === '1' ? 0.045 : p === '2' ? 0.032 : 0.022;
  const estimatedCalls = Math.round(avgMonthlyImpressions * estimatedCtr * 0.35);
  const estimatedBookings = Math.round(estimatedCalls * 0.4);
  const avgTicketInr = 1200; // disclosed assumption for payback calculation
  const revenuePotentialMonthly = estimatedBookings * avgTicketInr;
  const roiMultiple = monthlyMrr > 0 && revenuePotentialMonthly > 0 ? Number((revenuePotentialMonthly / monthlyMrr).toFixed(2)) : null;
  const paybackDays = monthlyMrr > 0 && revenuePotentialMonthly > 0 ? Math.ceil((monthlyMrr / revenuePotentialMonthly) * 30) : null;

  const liveCompetitor = competitors.find((r) => String(r.status).toUpperCase() === 'LIVE') || competitors[0] || null;
  const slotStatus = activeBlock
    ? 'Blocked'
    : matchSlot && matchSlot.availableSlots > 0
      ? 'Available'
      : liveCompetitor ? 'Occupied' : 'Unknown';

  // Suggest real scraped clinics matching city/speciality for this slot
  const potentialAccounts = db
    .prepare(
      `SELECT id, name, speciality, city, zone, rating, reviews_count, phone, on_practo
       FROM scraped_clinics
       WHERE lower(city) = ? AND (lower(speciality) LIKE ? OR lower(zone) LIKE ?)
       ORDER BY rating DESC, reviews_count DESC LIMIT 8`
    )
    .all(c, `%${k}%`, `%${z}%`);

  const pitch = matchSlot
    ? `In ${matchSlot.zone}, ${matchSlot.city}, "${matchSlot.keyword}" Position #${p} averages ${avgMonthlyImpressions.toLocaleString('en-IN')} monthly impressions (${matchSlot.utilization365} 365-day utilization). At ₹${monthlyMrr.toLocaleString('en-IN')}/mo estimated MRR, clinics can target ~${estimatedCalls} calls & ~${estimatedBookings} patient visits/mo.`
    : `No live Slot Utilization row matched ${city} / ${zone} / ${keyword} / Pos #${p}. Sync the Reach Toolkit sheet or configure Redash API keys in Bantu Settings.`;

  return {
    query: { city, zone, keyword, position: p },
    dataFound: Boolean(matchSlot || competitors.length > 0),
    slotStatus,
    errors,
    slot: matchSlot || null,
    activeBlock: activeBlock || null,
    coolingDays,
    metrics: {
      avgMonthlyImpressions,
      price3M,
      price6M: matchSlot?.price6M || 0,
      monthlyMrr,
      estimatedCalls,
      estimatedBookings,
      assumedAvgTicketInr: avgTicketInr,
      revenuePotentialMonthly,
      roiMultiple,
      paybackDays,
    },
    competitor: liveCompetitor,
    competitors,
    potentialAccounts,
    recommendationPitch: pitch,
    assumptionsNote:
      'Impressions, pricing, utilization, and competitor orders come from live sheet/Redash data. Call/booking/ROI projections apply disclosed CTR/booking benchmarks (4.5%/3.2%/2.2% CTR, 35% call share, 40% booking, ₹1,200 avg ticket).',
  };
}

export async function getSlotHeatmap() {
  let rows = [];
  try {
    rows = await reachToolkitService.loadSlotUtilization();
  } catch (err) {
    return { items: [], error: err.message };
  }
  const byCity = new Map();
  for (const r of rows) {
    const key = r.city;
    if (!byCity.has(key)) byCity.set(key, { city: key, totalSlots: 0, soldSlots: 0, availableSlots: 0, totalImpressions: 0, rows: 0 });
    const agg = byCity.get(key);
    agg.totalSlots += r.totalSlots || 0;
    agg.soldSlots += r.soldSlots || 0;
    agg.availableSlots += r.availableSlots || 0;
    agg.totalImpressions += r.avgMonthlyImpressions || 0;
    agg.rows++;
  }
  const items = Array.from(byCity.values())
    .map((c) => ({
      ...c,
      utilizationPct: c.totalSlots > 0 ? Math.round((c.soldSlots / c.totalSlots) * 100) : 0,
      demandSupplyRatio: c.totalSlots > 0 ? Math.round(c.totalImpressions / c.totalSlots) : 0,
    }))
    .sort((a, b) => b.totalImpressions - a.totalImpressions);
  return { items: items.slice(0, 40), totalCities: items.length };
}
