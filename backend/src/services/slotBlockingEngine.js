import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { getBantuSettingsInternal } from './bantuSettingsService.js';
import { logEvent } from './logger.js';

/**
 * Exact 8 Slot-Blocking Rules from `Reach Slot Update_Blocking` -> `Rules` tab:
 *   1. Hunting + full/partial payment received -> 5th of M+1 is last day of blocking
 *   2. Hunting + payment NOT received -> 72 Hours TAT for blocking
 *   3. UFR + full/partial payment received -> 5th of M+1 is last day of blocking
 *   4. UFR + payment NOT received -> 72 Hours blocked from churn date; >72h needs Madhusudan approval
 *   5. UFR Case -> Hunting cannot touch M0 and M+1 slot/practice until slot opening notification sent
 *   6. Prime UFR Base Touch Point -> Hunting cannot touch <3.5k MRR Prime MRR Base (needs Madhusudan approval)
 *   7. Special Block Request -> 120 Hours TAT for blocking without payment
 *   8. Renewal Account Hunted -> Renewal MRR transfers to ACM team
 */

export const SLOT_BLOCKING_RULES = [
  { id: 1, caseType: 'Hunting', condition: 'Full/partial payment received', policy: '5th of M+1 is the last day of blocking' },
  { id: 2, caseType: 'Hunting', condition: 'Payment not received', policy: '72 Hours TAT for blocking' },
  { id: 3, caseType: 'UFR', condition: 'Full/partial payment received', policy: '5th of M+1 is the last day of blocking' },
  { id: 4, caseType: 'UFR', condition: 'Payment not received', policy: '72 Hours from churn date; exception beyond 72h requires Madhusudan approval' },
  { id: 5, caseType: 'UFR Protection', condition: 'M0 or M+1 slot/practice', policy: 'Hunting cannot touch until slot opening notification is sent' },
  { id: 6, caseType: 'Prime UFR Base', condition: 'Prime MRR < ₹3,500', policy: 'Hunting cannot touch without Madhusudan special approval' },
  { id: 7, caseType: 'Special Block', condition: 'Payment not received', policy: '120 Hours TAT for blocking' },
  { id: 8, caseType: 'Renewal Hunted', condition: 'Renewal account hunted', policy: 'Renewal MRR transfers to ACM team (not kept as hunted MRR)' },
];

export function buildSlotKey(city, zone, keyword, position = '1') {
  return `${String(city || '').trim()}${String(zone || '').trim()}${String(keyword || '').trim()}${String(position || '1').trim()}`.replace(/\s+/g, '');
}

function getPaymentCutoffDate(nowDate, cutoffDay = 5) {
  const yr = nowDate.getUTCFullYear();
  const mo = nowDate.getUTCMonth();
  return new Date(Date.UTC(yr, mo + 1, cutoffDay, 23, 59, 59));
}

export function evaluateSlotBlockRules({
  caseType = 'Hunting',
  paymentReceived = false,
  product = 'Reach',
  mrr = 0,
  ufrMonthBucket = '',
  slotOpeningNotified = false,
  requestedTatHours = 0,
  isRenewalAccount = false,
}) {
  const settings = getBantuSettingsInternal();
  const now = new Date();
  const approver = settings.special_approver_name || 'Madhusudan';
  const defaultUfrTat = Number(settings.ufr_default_tat_hours) || 72;
  const specialTat = Number(settings.special_block_tat_hours) || 120;
  const primeFloor = Number(settings.prime_ufr_min_mrr) || 3500;
  const cutoffDay = Number(settings.payment_block_cutoff_day) || 5;
  const coolingDays = Number(settings.cooling_days) || 5;

  let ruleApplied = '';
  let tatHours = defaultUfrTat;
  let expiresAt = new Date(now.getTime() + tatHours * 3600 * 1000);
  let approvalStatus = 'approved';
  let blockedReason = null;
  let acmTransferRequired = false;
  const warnings = [];

  // Rule 5: Hunting blocked on UFR M0 / M+1 until opening notification sent
  if (
    settings.ufr_block_hunting_m0_m1 &&
    caseType === 'Hunting' &&
    (ufrMonthBucket === 'UFR' || ufrMonthBucket === 'Upcoming UFR') &&
    !slotOpeningNotified
  ) {
    blockedReason = `Rule 5: ${ufrMonthBucket} slot (M0/M+1) cannot be touched by Hunting until slot opening notification is sent.`;
    approvalStatus = 'pending_madhusudan';
    ruleApplied = 'Rule 5 (UFR M0/M+1 Protection)';
  }

  // Rule 6: Prime < 3.5k MRR Base protection
  if (
    !blockedReason &&
    caseType === 'Hunting' &&
    String(product).toLowerCase().includes('prime') &&
    Number(mrr) > 0 &&
    Number(mrr) < primeFloor
  ) {
    warnings.push(`Rule 6: Prime MRR ₹${mrr} is below ₹${primeFloor}. Special request requires ${approver} approval.`);
    approvalStatus = 'pending_madhusudan';
    ruleApplied = ruleApplied || `Rule 6 (Prime < ₹${primeFloor} Approval)`;
  }

  // Rule 8: Renewal account hunted -> ACM transfer
  if (caseType === 'Hunting' && isRenewalAccount) {
    acmTransferRequired = true;
    warnings.push('Rule 8: Renewal account hunted — Renewal MRR must be transferred to ACM team.');
  }

  if (caseType === 'Special') {
    tatHours = specialTat;
    expiresAt = new Date(now.getTime() + tatHours * 3600 * 1000);
    ruleApplied = ruleApplied || 'Rule 7 (Special Block — 120h TAT)';
    approvalStatus = 'pending_madhusudan';
  } else if (paymentReceived) {
    expiresAt = getPaymentCutoffDate(now, cutoffDay);
    tatHours = Math.max(24, Math.round((expiresAt.getTime() - now.getTime()) / 3600000));
    ruleApplied =
      ruleApplied ||
      (caseType === 'UFR'
        ? `Rule 3 (UFR + Payment — ${cutoffDay}th of M+1)`
        : `Rule 1 (Hunting + Payment — ${cutoffDay}th of M+1)`);
  } else {
    const reqHours = Number(requestedTatHours) || defaultUfrTat;
    tatHours = reqHours;
    expiresAt = new Date(now.getTime() + tatHours * 3600 * 1000);
    if (caseType === 'UFR' && reqHours > defaultUfrTat) {
      approvalStatus = 'pending_madhusudan';
      ruleApplied = ruleApplied || `Rule 4 (UFR >${defaultUfrTat}h exception — ${approver} approval)`;
      warnings.push(`Rule 4: Blocking beyond ${defaultUfrTat}h requires ${approver}'s approval.`);
    } else {
      ruleApplied =
        ruleApplied ||
        (caseType === 'UFR'
          ? `Rule 4 (UFR No Payment — ${defaultUfrTat}h TAT)`
          : `Rule 2 (Hunting No Payment — ${defaultUfrTat}h TAT)`);
    }
  }

  const coolingEndsAt = new Date(expiresAt.getTime() + coolingDays * 86400 * 1000);

  return {
    allowed: !blockedReason || approvalStatus === 'pending_madhusudan',
    blockedReason,
    ruleApplied,
    tatHours,
    expiresAt: expiresAt.toISOString(),
    coolingEndsAt: coolingEndsAt.toISOString(),
    coolingDays,
    approvalStatus,
    acmTransferRequired,
    warnings,
  };
}

export function releaseExpiredBlocks() {
  const nowIso = new Date().toISOString();
  const expired = db
    .prepare("SELECT * FROM slot_blocks WHERE status = 'blocked' AND expires_at < ?")
    .all(nowIso);
  for (const row of expired) {
    let trail = [];
    try { trail = JSON.parse(row.audit_trail || '[]'); } catch {}
    trail.push({ at: nowIso, action: 'auto_expired', detail: 'TAT expired — moved to cooling' });
    db.prepare("UPDATE slot_blocks SET status = 'cooling', updated_at = ?, audit_trail = ? WHERE id = ?").run(
      nowIso,
      JSON.stringify(trail),
      row.id
    );
  }
  const cooled = db
    .prepare("SELECT * FROM slot_blocks WHERE status = 'cooling' AND cooling_ends_at != '' AND cooling_ends_at < ?")
    .all(nowIso);
  for (const row of cooled) {
    let trail = [];
    try { trail = JSON.parse(row.audit_trail || '[]'); } catch {}
    trail.push({ at: nowIso, action: 'cooling_complete', detail: 'Cooling period completed — open to sell' });
    db.prepare("UPDATE slot_blocks SET status = 'open', updated_at = ?, audit_trail = ? WHERE id = ?").run(
      nowIso,
      JSON.stringify(trail),
      row.id
    );
  }
  return { movedToCooling: expired.length, opened: cooled.length };
}

export function listSlotBlocks({ status = '', city = '', spoc = '' } = {}) {
  releaseExpiredBlocks();
  let sql = 'SELECT * FROM slot_blocks WHERE 1=1';
  const params = [];
  if (status) { sql += ' AND status = ?'; params.push(status); }
  if (city) { sql += ' AND lower(city) = lower(?)'; params.push(city); }
  if (spoc) { sql += ' AND lower(spoc) LIKE lower(?)'; params.push(`%${spoc}%`); }
  sql += ' ORDER BY created_at DESC LIMIT 300';
  return db.prepare(sql).all(...params).map((r) => ({
    ...r,
    payment_received: r.payment_received === 1,
    acm_transfer_required: r.acm_transfer_required === 1,
    audit_trail: (() => { try { return JSON.parse(r.audit_trail || '[]'); } catch { return []; } })(),
  }));
}

export function createSlotBlock(payload, actorName = 'User') {
  releaseExpiredBlocks();
  const {
    city,
    zone,
    keyword,
    position = '1',
    caseType = 'Hunting',
    paymentReceived = false,
    paymentLink = '',
    clinicName,
    fabId = '',
    mrr = 0,
    product = 'Reach',
    spoc = '',
    ufrMonthBucket = '',
    slotOpeningNotified = false,
    requestedTatHours = 0,
    isRenewalAccount = false,
    notes = '',
  } = payload || {};

  if (!city || !zone || !keyword || !clinicName) {
    throw new Error('city, zone, keyword, and clinicName are required to block a slot.');
  }

  const slotKey = buildSlotKey(city, zone, keyword, position);
  // Prevent double-blocking the same slot!
  const existing = db
    .prepare("SELECT * FROM slot_blocks WHERE slot_key = ? AND status = 'blocked' LIMIT 1")
    .get(slotKey);
  if (existing) {
    throw new Error(
      `Double-block prevented: slot ${slotKey} is already blocked by ${existing.spoc || existing.blocked_by} for ${existing.clinic_name} until ${existing.expires_at}.`
    );
  }

  const evalRes = evaluateSlotBlockRules({
    caseType,
    paymentReceived: Boolean(paymentReceived),
    product,
    mrr: Number(mrr) || 0,
    ufrMonthBucket,
    slotOpeningNotified: Boolean(slotOpeningNotified),
    requestedTatHours,
    isRenewalAccount: Boolean(isRenewalAccount),
  });

  const nowIso = new Date().toISOString();
  const id = nanoid();
  const trail = [
    {
      at: nowIso,
      action: 'created',
      actor: actorName,
      detail: `${evalRes.ruleApplied} | status=${evalRes.approvalStatus}`,
    },
  ];

  db.prepare(
    `INSERT INTO slot_blocks (
      id, slot_key, city, zone, keyword, position, case_type, payment_received, payment_link,
      clinic_name, fab_id, mrr, blocked_by, spoc, approval_status, approved_by, tat_hours,
      rule_applied, acm_transfer_required, blocked_at, expires_at, cooling_ends_at,
      status, notes, audit_trail, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id, slotKey, city.trim(), zone.trim(), keyword.trim(), String(position).trim(),
    caseType, paymentReceived ? 1 : 0, paymentLink,
    clinicName.trim(), fabId, Number(mrr) || 0, actorName, spoc || actorName,
    evalRes.approvalStatus, evalRes.approvalStatus === 'approved' ? 'auto_rule' : '',
    evalRes.tatHours, evalRes.ruleApplied, evalRes.acmTransferRequired ? 1 : 0,
    nowIso, evalRes.expiresAt, evalRes.coolingEndsAt,
    'blocked', notes, JSON.stringify(trail), nowIso, nowIso
  );

  logEvent({
    type: 'info',
    category: 'slot_blocking',
    message: `Slot blocked: ${slotKey} for ${clinicName} (${evalRes.ruleApplied})`,
    detail: `actor=${actorName}, expires=${evalRes.expiresAt}`,
  });

  const created = db.prepare('SELECT * FROM slot_blocks WHERE id = ?').get(id);
  return {
    block: {
      ...created,
      payment_received: created.payment_received === 1,
      acm_transfer_required: created.acm_transfer_required === 1,
      audit_trail: trail,
    },
    evaluation: evalRes,
  };
}

export function updateSlotBlockStatus(id, { action, notes = '' }, actorName = 'Admin') {
  const row = db.prepare('SELECT * FROM slot_blocks WHERE id = ?').get(id);
  if (!row) throw new Error('Slot block not found');
  const nowIso = new Date().toISOString();
  let trail = [];
  try { trail = JSON.parse(row.audit_trail || '[]'); } catch {}

  let nextStatus = row.status;
  let nextApproval = row.approval_status;
  let approvedBy = row.approved_by;

  if (action === 'approve') {
    nextApproval = 'approved';
    approvedBy = actorName;
    trail.push({ at: nowIso, action: 'approved', actor: actorName, detail: notes || 'Approved' });
  } else if (action === 'reject') {
    nextApproval = 'rejected';
    nextStatus = 'released';
    trail.push({ at: nowIso, action: 'rejected', actor: actorName, detail: notes || 'Rejected & released' });
  } else if (action === 'release') {
    nextStatus = 'released';
    trail.push({ at: nowIso, action: 'released', actor: actorName, detail: notes || 'Manually released' });
  } else {
    throw new Error(`Unsupported action: ${action}`);
  }

  db.prepare(
    'UPDATE slot_blocks SET status = ?, approval_status = ?, approved_by = ?, notes = ?, audit_trail = ?, updated_at = ? WHERE id = ?'
  ).run(nextStatus, nextApproval, approvedBy, notes || row.notes, JSON.stringify(trail), nowIso, id);

  return { ...db.prepare('SELECT * FROM slot_blocks WHERE id = ?').get(id), audit_trail: trail };
}
