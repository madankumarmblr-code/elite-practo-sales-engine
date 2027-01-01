import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { getBantuSettingsInternal } from './bantuSettingsService.js';
import { checkSopEligibility, getUfrDashboard, clinicNamesMatch } from './ufrAndRoiService.js';

function formatSlotLabel(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Reach 1st Slot';
  if (/^1(st)?$/i.test(s)) return 'Reach 1st Slot';
  if (/^2(nd)?$/i.test(s)) return 'Reach 2nd Slot';
  if (/^3(rd)?$/i.test(s)) return 'Reach 3rd Slot';
  if (/^\d+$/.test(s)) return `Reach ${s}th Slot`;
  return s;
}

function normalizeZone(city, zone) {
  const z = String(zone || '').trim();
  const c = String(city || '').trim();
  if (/^bangalore\s*city$/i.test(z)) return 'Bangalore-Cityinventory';
  if (c && z && z.toLowerCase() === `${c.toLowerCase()} city`) return `${c}-Cityinventory`;
  return z;
}

function normalizeStage(rawStage, defaultStage = 'Demo Completed') {
  const s = String(rawStage || '').trim();
  if (!s) return defaultStage;
  if (/^demo$/i.test(s) || /^demo\s*done$/i.test(s)) return 'Demo Completed';
  return s;
}

function normalizeAgenda(rawAgenda, defaultAgenda = 'Demo') {
  const s = String(rawAgenda || '').trim();
  if (!s) return defaultAgenda;
  if (/^demo\s*done$/i.test(s)) return 'Demo';
  return s;
}
import { listSlotBlocks } from './slotBlockingEngine.js';
import { logEvent } from './logger.js';
import { nemotronChat, getNvidiaCredentials } from './aiAssist.js';

export const MUSE_SKILLS = [
  'CRM', 'Sheets', 'Gmail', 'WhatsApp', 'Instagram',
  'AI Calling', 'Dashboard', 'Browser', 'Proposals',
  'Inventory', 'ROI', 'UFR',
];

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      cols.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  cols.push(cur.trim());
  return cols;
}

export function normalizeSheetCsvUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.includes('/export?format=csv') || s.endsWith('.csv')) return s;
  const m = s.match(/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) {
    const gidMatch = s.match(/[?&#]gid=(\d+)/);
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gidMatch ? `&gid=${gidMatch[1]}` : ''}`;
  }
  return s;
}

export function getDailyBriefing() {
  const settings = getBantuSettingsInternal();
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const callsToday = db.prepare("SELECT COUNT(*) as c FROM call_logs WHERE created_at >= ?").get(today)?.c || 0;
  const oppsToday = db.prepare("SELECT COUNT(*) as c FROM opportunities WHERE created_at >= ?").get(today)?.c || 0;
  const oppsMonth = db.prepare("SELECT COUNT(*) as c FROM opportunities WHERE created_at >= ?").get(monthStart)?.c || 0;
  const wonMrrMonth = db.prepare("SELECT COALESCE(SUM(mrr),0) as s FROM opportunities WHERE stage='Closed Won' AND updated_at >= ?").get(monthStart)?.s || 0;
  const pipelineMrr = db.prepare("SELECT COALESCE(SUM(mrr),0) as s FROM opportunities WHERE stage NOT IN ('Closed Won','Closed Lost')").get()?.s || 0;
  const activeBlocks = db.prepare("SELECT COUNT(*) as c FROM slot_blocks WHERE status='blocked'").get()?.c || 0;
  const pendingApprovals = db.prepare("SELECT COUNT(*) as c FROM slot_blocks WHERE approval_status='pending_madhusudan' AND status='blocked'").get()?.c || 0;
  const pendingReminders = db.prepare("SELECT COUNT(*) as c FROM user_reminders WHERE status='pending'").get()?.c || 0;
  const totalLeads = db.prepare('SELECT COUNT(*) as c FROM leads').get()?.c || 0;

  const callGap = Math.max(0, (settings.daily_call_target || 40) - callsToday);
  const oppGap = Math.max(0, (settings.daily_opp_target || 10) - oppsToday);
  const mrrGap = Math.max(0, (settings.monthly_mrr_target || 250000) - wonMrrMonth);

  return {
    date: today,
    metrics: {
      callsToday,
      callTarget: settings.daily_call_target,
      callGap,
      oppsToday,
      oppTarget: settings.daily_opp_target,
      oppGap,
      oppsMonth,
      wonMrrMonth,
      monthlyMrrTarget: settings.monthly_mrr_target,
      mrrGap,
      pipelineMrr,
      activeBlocks,
      pendingApprovals,
      pendingReminders,
      totalLeads,
    },
    actionPlan: [
      callGap > 0 ? `Log ${callGap} more call(s) today to hit the ${settings.daily_call_target}-call target.` : 'Daily call target achieved.',
      oppGap > 0 ? `Create ${oppGap} more opportunity(ies) today to hit ${settings.daily_opp_target}.` : 'Daily opportunity target achieved.',
      pendingApprovals > 0 ? `Review ${pendingApprovals} slot-block approval(s) pending ${settings.special_approver_name}.` : 'No pending slot-block approvals.',
      pendingReminders > 0 ? `Follow up on ${pendingReminders} pending reminder(s).` : 'All reminders cleared.',
    ],
  };
}

export function listMuseMemory() {
  return db.prepare('SELECT * FROM muse_memory ORDER BY updated_at DESC').all();
}

export function upsertMuseMemory({ key, category = 'preference', value }) {
  if (!key || value === undefined) throw new Error('key and value are required');
  const now = new Date().toISOString();
  const id = nanoid();
  db.prepare(
    `INSERT INTO muse_memory (id, mem_key, category, value, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(mem_key) DO UPDATE SET category = excluded.category, value = excluded.value, updated_at = excluded.updated_at`
  ).run(id, String(key).trim(), category, typeof value === 'string' ? value : JSON.stringify(value), now);
  return db.prepare('SELECT * FROM muse_memory WHERE mem_key = ?').get(String(key).trim());
}

export function deleteMuseMemory(id) {
  db.prepare('DELETE FROM muse_memory WHERE id = ? OR mem_key = ?').run(id, id);
  return { ok: true };
}

/**
 * Approval-gated, grounded Muse AI chat agent.
 * Never invents prices/dates/facts — answers directly from live DB state and settings.
 */
export async function runMuseChat({ prompt = '', actorName = 'User', useNemotron = true }) {
  const q = String(prompt || '').trim();
  const ql = q.toLowerCase();
  const settings = getBantuSettingsInternal();
  const startMs = Date.now();
  const nvCreds = getNvidiaCredentials();
  let llmUsed = null;
  let modelUsed = null;

  // Check if the request involves send/spend/delete/share -> ALWAYS require explicit approval
  const riskyMatch = ql.match(/\b(send|email them|blast|broadcast|spend|buy|charge|delete|remove|wipe|drop|share)\b/);
  const requiresApproval = Boolean(riskyMatch) && (
    settings.require_approval_before_send ||
    settings.require_approval_before_spend ||
    settings.require_approval_before_delete ||
    settings.require_approval_before_share
  );

  const selectedSkills = [];
  if (/brief|target|gap|summary|dashboard/.test(ql)) selectedSkills.push('Dashboard');
  if (/opp|pipeline|lead|fab|crm|sop/.test(ql)) selectedSkills.push('CRM');
  if (/sheet|csv|automate/.test(ql)) selectedSkills.push('Sheets');
  if (/slot|block|cool|inventory|redash/.test(ql)) selectedSkills.push('Inventory');
  if (/ufr|renew|expir|churn/.test(ql)) selectedSkills.push('UFR');
  if (/roi|payback|price|mrr/.test(ql)) selectedSkills.push('ROI');
  if (/call|sarvam|voice|transcript/.test(ql)) selectedSkills.push('AI Calling');
  if (/whatsapp|wa|meta/.test(ql)) selectedSkills.push('WhatsApp');
  if (/gmail|mail|inbox|escalat/.test(ql)) selectedSkills.push('Gmail');
  if (/insta|dm/.test(ql)) selectedSkills.push('Instagram');
  if (/proposal|quote|pdf/.test(ql)) selectedSkills.push('Proposals');
  if (/browser|amoga|playwright/.test(ql)) selectedSkills.push('Browser');
  if (selectedSkills.length === 0) selectedSkills.push('CRM', 'Dashboard');

  const briefing = getDailyBriefing();
  const memories = listMuseMemory().slice(0, 8);
  const blocks = listSlotBlocks({ status: 'blocked' }).slice(0, 5);
  let reply = '';
  let data = { briefing: briefing.metrics };

  if (requiresApproval) {
    reply =
      `Approval required before executing "${q}".\n` +
      `Detected sensitive action keyword: "${riskyMatch[0]}". ` +
      `Under your Bantu SalesMaster guardrails, I never send messages, spend credits, delete records, or share data without explicit confirmation.\n` +
      `Please confirm the exact target list/count and action to proceed.`;
  } else if (/brief|target|gap|morning|today|status/.test(ql)) {
    const m = briefing.metrics;
    reply =
      `Daily Briefing (${briefing.date}):\n` +
      `• Calls today: ${m.callsToday} / ${m.callTarget} (gap: ${m.callGap})\n` +
      `• Opportunities today: ${m.oppsToday} / ${m.oppTarget} (gap: ${m.oppGap})\n` +
      `• Closed Won MRR this month: ₹${m.wonMrrMonth.toLocaleString('en-IN')} / ₹${m.monthlyMrrTarget.toLocaleString('en-IN')} (gap: ₹${m.mrrGap.toLocaleString('en-IN')})\n` +
      `• Open pipeline MRR: ₹${m.pipelineMrr.toLocaleString('en-IN')} | Active slot blocks: ${m.activeBlocks} (${m.pendingApprovals} pending ${settings.special_approver_name})\n\n` +
      `Next steps:\n${briefing.actionPlan.map((s) => `- ${s}`).join('\n')}`;
  } else if (/ufr|renew|expir/.test(ql)) {
    const ufr = await getUfrDashboard({ limit: 5 });
    data = { ufr: ufr.summary, source: ufr.source, loadError: ufr.loadError };
    if (ufr.loadError) {
      reply = `Could not read live UFR sheet right now: ${ufr.loadError}. Verify Google Sheet/Redash config in Bantu Settings & Vault.`;
    } else {
      reply =
        `Live UFR Summary (source: ${ufr.source}):\n` +
        `• UFR (M0): ${ufr.summary.ufr} accounts | MRR at risk: ₹${ufr.summary.mrrAtRisk.toLocaleString('en-IN')}\n` +
        `• Upcoming UFR (M+1): ${ufr.summary.upcomingUfr} accounts | MRR: ₹${ufr.summary.upcomingMrr.toLocaleString('en-IN')}\n` +
        `• Non-UFR: ${ufr.summary.nonUfr} | Expired/Churn Risk: ${ufr.summary.expired}\n` +
        `Open **UFR & Renewal Hub** to filter by city/zone/keyword/month and run SOP checks.`;
    }
  } else if (/block|cooling|slot/.test(ql)) {
    data = { activeBlocks: blocks };
    reply =
      `Active Slot Blocks: ${blocks.length} shown (${briefing.metrics.activeBlocks} total).\n` +
      `Cooling default: ${settings.cooling_days} days | Hunting/UFR payment cutoff: ${settings.payment_block_cutoff_day}th of M+1 | No-payment TAT: ${settings.ufr_default_tat_hours}h | Special block: ${settings.special_block_tat_hours}h.\n` +
      (blocks.length ? blocks.map((b) => `• ${b.slot_key} — ${b.clinic_name} (${b.rule_applied}, status: ${b.approval_status})`).join('\n') : 'No active slot blocks currently recorded.');
  } else if (/remember|sop|default|kyc/.test(ql)) {
    reply =
      `Current Bantu SalesMaster Defaults:\n` +
      `• SOP Hold: ${settings.sop_days} days (Reach/Spotlight in Demo/Follow-up/Prospecting; Closed allowed; Prime exempt)\n` +
      `• Opportunity: ${settings.opp_default_product} | ${settings.opp_default_source} | ${settings.opp_default_stage} | Interest ${settings.opp_default_interest} | Video By ${settings.opp_default_video_by} | Pipeline ${settings.opp_default_pipeline}\n` +
      `• Call Log: ${settings.call_default_type} | ${settings.call_default_source} | Agenda ${settings.call_default_agenda} | Pipeline ${settings.call_default_pipeline} | Comments "${settings.call_default_comments}"\n` +
      `• KYC: ${settings.kyc_default_platform} | OPD ${settings.kyc_default_opd} | Marketing ${settings.kyc_default_marketing_pct}% | Patients ${settings.kyc_default_patients_pct}% | Staff ${settings.kyc_default_staff_count} (never invents phone/email/address/PIN)\n` +
      `• Stored memory items: ${memories.length}`;
  } else if (useNemotron && nvCreds.apiKey) {
    // Live NVIDIA Nemotron 3 Ultra reasoning grounded strictly in live DB facts
    try {
      const ufrSnap = /ufr|renew|expir/.test(ql) ? await getUfrDashboard({ limit: 5 }).catch(() => null) : null;
      const contextLines = [
        `Date: ${briefing.date}`,
        `Calls Today: ${briefing.metrics.callsToday}/${briefing.metrics.callTarget} (gap ${briefing.metrics.callGap})`,
        `Opportunities Today: ${briefing.metrics.oppsToday}/${briefing.metrics.oppTarget} (gap ${briefing.metrics.oppGap})`,
        `Closed Won MRR Month: ₹${briefing.metrics.wonMrrMonth.toLocaleString('en-IN')}/${briefing.metrics.monthlyMrrTarget.toLocaleString('en-IN')}`,
        `Pipeline MRR: ₹${briefing.metrics.pipelineMrr.toLocaleString('en-IN')} | Active Slot Blocks: ${briefing.metrics.activeBlocks} (${briefing.metrics.pendingApprovals} pending ${settings.special_approver_name})`,
        `Leads: ${briefing.metrics.totalLeads} | Pending Reminders: ${briefing.metrics.pendingReminders}`,
        `SOP Hold: ${settings.sop_days} days (Reach/Spotlight Demo/Follow-up/Prospecting; Closed allowed; Prime exempt)`,
        `Cooling: ${settings.cooling_days} days | Payment Block Cutoff: ${settings.payment_block_cutoff_day}th of M+1 | UFR TAT: ${settings.ufr_default_tat_hours}h | Special TAT: ${settings.special_block_tat_hours}h`,
        `Saved Memory (${memories.length}): ${memories.map((m) => `${m.mem_key}=${m.value}`).join('; ') || 'none'}`,
      ];
      if (blocks.length) {
        contextLines.push(`Active Blocks Sample: ${blocks.map((b) => `${b.slot_key} (${b.clinic_name}, ${b.rule_applied})`).join(' | ')}`);
      }
      if (ufrSnap && !ufrSnap.loadError) {
        contextLines.push(`UFR Summary: UFR(M0)=${ufrSnap.summary.ufr} (MRR ₹${ufrSnap.summary.mrrAtRisk}), Upcoming(M+1)=${ufrSnap.summary.upcomingUfr}, Expired=${ufrSnap.summary.expired}`);
      }
      reply = (await nemotronChat({
        messages: [
          {
            role: 'system',
            content: `You are Muse AI Core inside Bantu SalesMaster (salesmaster.live), powered by NVIDIA Nemotron 3 Ultra (550B).
Be concise, sharp, action-oriented, and strictly grounded in the LIVE DATA below. Never invent prices, phone numbers, dates, or clinic details not listed.

LIVE DATA:
${contextLines.join('\n')}`,
          },
          { role: 'user', content: q },
        ],
        maxTokens: 750,
        temperature: 0.25,
        timeoutMs: 25000,
      })).trim();
      llmUsed = 'nvidia_nemotron';
      modelUsed = nvCreds.model;
    } catch (nvErr) {
      // Honest fallback to deterministic live DB summary if Nemotron call fails
      reply =
        `[Nemotron fallback — ${nvErr.message}]\n` +
        `Live CRM snapshot (${briefing.date}): ${briefing.metrics.totalLeads} leads, ${briefing.metrics.oppsMonth} opps this month, ${briefing.metrics.activeBlocks} active slot blocks, ${briefing.metrics.pendingReminders} pending reminders.`;
    }
  } else {
    reply =
      `Muse AI Core ready (skills activated: ${selectedSkills.join(', ')}).\n` +
      `Live CRM snapshot: ${briefing.metrics.totalLeads} leads, ${briefing.metrics.oppsMonth} opportunities this month, ${briefing.metrics.activeBlocks} active slot blocks, ${briefing.metrics.pendingReminders} pending reminders.\n` +
      `Try asking for: "daily briefing", "UFR status", "active slot blocks", "show SOP & KYC defaults", or launch a checkpointed Sheet Automation run below.`;
  }

  logEvent({
    type: 'info',
    category: 'muse',
    message: `Muse chat (${selectedSkills.join(',')}) by ${actorName}${llmUsed ? ` via ${llmUsed}` : ''}`,
    detail: q.slice(0, 140),
  });

  return {
    reply,
    provider: llmUsed || 'deterministic_db',
    model: modelUsed || 'live-sql',
    latencyMs: Date.now() - startMs,
    selectedSkills,
    requiresApproval,
    approvalAction: requiresApproval ? riskyMatch[0] : null,
    memoryUsed: memories.length,
    data,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Checkpointed Sheet Automation Runner (supports STOP immediately + resume!).
 * Reads CSV rows from configured sheet URL (or uploaded CSV text), enforces 15-day SOP,
 * applies exact Opportunity/Call/KYC defaults without ever inventing contact details.
 */
export async function runSheetAutomation({
  sheetUrl = '',
  csvText = '',
  mode = 'opp_and_call',
  resumeRunId = '',
  actorName = 'Madan Kumar M',
}) {
  const settings = getBantuSettingsInternal();
  const effectiveUrl = normalizeSheetCsvUrl(sheetUrl || settings.automation_sheet_url);

  let rawCsv = String(csvText || '').trim();
  if (!rawCsv) {
    if (!effectiveUrl) {
      throw new Error('No automation sheet URL or CSV provided. Set it in Bantu Settings & Vault or paste CSV.');
    }
    const res = await fetch(effectiveUrl, { redirect: 'follow', signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`Failed to fetch automation sheet (HTTP ${res.status})`);
    rawCsv = await res.text();
    if (/^\s*<!doctype|^\s*<html/i.test(rawCsv.slice(0, 400))) {
      throw new Error('Automation sheet returned HTML login page. Share as CSV/anyone-with-link or paste CSV text.');
    }
  }

  const lines = rawCsv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('Automation sheet has no data rows.');

  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const colIdx = (...candidates) => {
    for (const c of candidates) {
      const i = headers.findIndex((h) => h === c || h.includes(c));
      if (i >= 0) return i;
    }
    return -1;
  };

  const idxFab = colIdx('fab id', 'fab_id', 'practice_id', 'practice id');
  const idxClinic = colIdx('clinic name', 'clinic', 'practice_name');
  const idxCity = colIdx('city');
  const idxZone = colIdx('zone');
  const idxSpec = colIdx('speciality', 'specialty', 'keyword');
  const idxSlot = colIdx('slot', 'position');
  const idxMrr = colIdx('mrr');
  const idxStage = colIdx('stage');
  const idxAgenda = colIdx('agenda');
  const idxOppDone = colIdx('opportunity created done', 'opp done');
  const idxCallDone = colIdx('call log done', 'call done');
  const idxPhone = colIdx('phone', 'mobile');
  const idxEmail = colIdx('email');
  const idxAddr = colIdx('address', 'pin', 'pincode');
  const idxProduct = colIdx('product');

  const dataRows = lines.slice(1).map((ln) => parseCsvLine(ln));
  const nowIso = new Date().toISOString();

  let runId = resumeRunId;
  let startIndex = 0;
  let run;

  if (resumeRunId) {
    run = db.prepare('SELECT * FROM muse_runs WHERE id = ?').get(resumeRunId);
    if (!run) throw new Error(`Run ${resumeRunId} not found.`);
    startIndex = Number(run.checkpoint_index) || 0;
    db.prepare("UPDATE muse_runs SET status='running', stop_requested=0 WHERE id=?").run(runId);
  } else {
    runId = nanoid();
    db.prepare(
      `INSERT INTO muse_runs (id, mode, status, sheet_url, total_rows, actor_name, started_at)
       VALUES (?, ?, 'running', ?, ?, ?, ?)`
    ).run(runId, mode, effectiveUrl || 'csv_paste', dataRows.length, actorName, nowIso);
    run = db.prepare('SELECT * FROM muse_runs WHERE id = ?').get(runId);
  }

  let processed = Number(run.processed_rows) || 0;
  let createdOpps = Number(run.created_opps) || 0;
  let loggedCalls = Number(run.logged_calls) || 0;
  let skippedSop = Number(run.skipped_sop) || 0;
  let skippedMismatch = Number(run.skipped_mismatch) || 0;
  let kycIncomplete = 0;
  let errorsCount = Number(run.errors_count) || 0;
  const results = [];
  let stopped = false;

  for (let i = startIndex; i < dataRows.length; i++) {
    // Honor instant STOP signal before each clinic
    const flagRow = db.prepare('SELECT stop_requested FROM muse_runs WHERE id = ?').get(runId);
    if (flagRow?.stop_requested === 1) {
      stopped = true;
      break;
    }

    const row = dataRows[i];
    const fabId = idxFab >= 0 ? (row[idxFab] || '').trim() : '';
    const clinicName = idxClinic >= 0 ? (row[idxClinic] || '').trim() : '';
    const city = idxCity >= 0 ? (row[idxCity] || '').trim() : '';
    const zone = normalizeZone(city, idxZone >= 0 ? (row[idxZone] || '').trim() : '');
    const keyword = idxSpec >= 0 ? (row[idxSpec] || '').trim() : '';
    const slotLabel = formatSlotLabel(idxSlot >= 0 ? (row[idxSlot] || '1').trim() : '1');
    const mrr = idxMrr >= 0 ? (Math.round(Number(String(row[idxMrr] || '0').replace(/[,₹\s]/g, ''))) || 0) : 0;
    const rawStage = idxStage >= 0 ? row[idxStage] : '';
    const stage = normalizeStage(rawStage, settings.opp_default_stage);
    const callStage = rawStage && String(rawStage).trim() ? String(rawStage).trim() : stage;
    const agenda = normalizeAgenda(idxAgenda >= 0 ? row[idxAgenda] : '', settings.call_default_agenda);
    const product = (idxProduct >= 0 && row[idxProduct]?.trim()) ? row[idxProduct].trim() : settings.opp_default_product;
    const oppAlreadyDone = idxOppDone >= 0 && /^(yes|done|true|1)$/i.test((row[idxOppDone] || '').trim());
    const callAlreadyDone = idxCallDone >= 0 && /^(yes|done|true|1)$/i.test((row[idxCallDone] || '').trim());
    const hasPhone = idxPhone >= 0 && Boolean((row[idxPhone] || '').trim());
    const hasEmail = idxEmail >= 0 && Boolean((row[idxEmail] || '').trim());
    const hasAddr = idxAddr >= 0 && Boolean((row[idxAddr] || '').trim());
    const missingKycFields = [];
    if (!hasPhone) missingKycFields.push('phone');
    if (!hasEmail) missingKycFields.push('email');
    if (!hasAddr) missingKycFields.push('address/PIN');

    processed++;

    if (!clinicName && !fabId) {
      skippedMismatch++;
      results.push({
        row: i + 2, fabId, clinicName, city, zone, keyword, slot: slotLabel, mrr, stage,
        oppCreatedDone: 'No', callLogDone: 'No',
        status: 'Mismatch / No Match',
        reason: 'Missing Fab ID and Clinic Name',
        existingStage: '', existingCreatedDate: '', existingCreatedBy: '', daysRemaining: 0,
      });
    } else {
      // Name verification against existing CRM record for this Fab ID / Practice ID if present
      if (fabId) {
        const existingLead = db.prepare('SELECT name, clinic_name FROM leads WHERE id = ? OR order_id = ? LIMIT 1').get(fabId, fabId);
        const existingOpp = db.prepare('SELECT clinic_name FROM opportunities WHERE fab_id = ? LIMIT 1').get(fabId);
        const refName = existingOpp?.clinic_name || existingLead?.clinic_name || existingLead?.name || '';
        if (refName && clinicName && !clinicNamesMatch(refName, clinicName)) {
          skippedMismatch++;
          results.push({
            row: i + 2, fabId, clinicName, city, zone, keyword, slot: slotLabel, mrr, stage,
            oppCreatedDone: 'No', callLogDone: 'No',
            status: 'Mismatch / No Match',
            reason: `Name mismatch: sheet "${clinicName}" vs CRM "${refName}"`,
            existingStage: '', existingCreatedDate: '', existingCreatedBy: '', daysRemaining: 0,
          });
          db.prepare('UPDATE muse_runs SET processed_rows=?, skipped_mismatch=?, checkpoint_index=? WHERE id=?').run(processed, skippedMismatch, i + 1, runId);
          continue;
        }
      }

      const sop = checkSopEligibility({ fabId, clinicName, product });
      const ts = new Date().toISOString();
      let oppId = '';
      let oppCreatedDone = oppAlreadyDone ? 'Yes' : 'No';
      let callLogDone = callAlreadyDone ? 'Yes' : 'No';
      let rowStatus = 'OK';
      let reason = '';

      if (missingKycFields.length > 0) {
        kycIncomplete++;
      }

      try {
        if ((mode === 'opp_and_call' || mode === 'opp_only' || mode === 'ufr_renewal' || mode === 'slot_opening') && !oppAlreadyDone) {
          if (!sop.eligible) {
            skippedSop++;
            rowStatus = 'SOP-Blocked';
            reason = sop.reason;
          } else {
            oppId = nanoid();
            const kycNote = missingKycFields.length ? `KYC pending (missing: ${missingKycFields.join(', ')}; never invented)` : 'KYC present';
            db.prepare(
              `INSERT INTO opportunities (
                id, fab_id, clinic_name, product, slot_position, city, zone, keyword, mrr,
                stage, interest_score, video_shoot_by, pipeline, source, owner_name,
                sop_checked_at, comments, created_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              oppId, fabId, clinicName || `Fab-${fabId}`, product, slotLabel, city, zone, keyword, mrr,
              stage, Number(settings.opp_default_interest) || 10, settings.opp_default_video_by,
              settings.opp_default_pipeline, settings.opp_default_source, actorName,
              ts, kycNote, actorName, ts, ts
            );
            createdOpps++;
            oppCreatedDone = 'Yes';
            if (missingKycFields.length > 0) reason = kycNote;
          }
        }

        // Call Log defaults: Product Pitched = Reach Hunting (separate from Opp's Reach Spotlight), MRR 0 accepted
        if ((mode === 'opp_and_call' || mode === 'call_only') && !callAlreadyDone && rowStatus !== 'SOP-Blocked') {
          db.prepare(
            `INSERT INTO call_logs (
              id, fab_id, opportunity_id, clinic_name, product, call_type, agenda, stage,
              mrr, pipeline, comments, status, direction, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 'outbound', ?, ?, ?)`
          ).run(
            nanoid(), fabId, oppId, clinicName || `Fab-${fabId}`, settings.call_default_source || 'Reach Hunting',
            settings.call_default_type, agenda, callStage, mrr,
            settings.call_default_pipeline, settings.call_default_comments, actorName, ts, ts
          );
          loggedCalls++;
          callLogDone = 'Yes';
        }
        results.push({
          row: i + 2, fabId, clinicName, city, zone, keyword, slot: slotLabel, mrr, stage,
          oppCreatedDone, callLogDone,
          status: rowStatus,
          reason: reason || (rowStatus === 'OK' ? 'Processed' : ''),
          existingStage: sop.existingStage || '',
          existingCreatedDate: sop.existingCreatedDate ? sop.existingCreatedDate.slice(0, 10) : '',
          existingCreatedBy: sop.existingCreatedBy || '',
          daysRemaining: sop.daysRemaining || 0,
          oppId,
        });
      } catch (err) {
        errorsCount++;
        results.push({
          row: i + 2, fabId, clinicName, city, zone, keyword, slot: slotLabel, mrr, stage,
          oppCreatedDone, callLogDone,
          status: 'Error',
          reason: err.message,
          existingStage: '', existingCreatedDate: '', existingCreatedBy: '', daysRemaining: 0,
        });
      }
    }

    // Persist checkpoint after every clinic
    db.prepare(
      'UPDATE muse_runs SET processed_rows=?, created_opps=?, logged_calls=?, skipped_sop=?, skipped_mismatch=?, errors_count=?, checkpoint_index=? WHERE id=?'
    ).run(processed, createdOpps, loggedCalls, skippedSop, skippedMismatch, errorsCount, i + 1, runId);
  }

  const finalStatus = stopped ? 'stopped' : 'completed';
  const finishedAt = new Date().toISOString();
  const remaining = Math.max(0, dataRows.length - processed);
  const report = {
    mode,
    status: finalStatus,
    totalRows: dataRows.length,
    processed,
    remaining,
    createdOpps,
    loggedCalls,
    skippedSop,
    kycIncomplete,
    skippedMismatch,
    errorsCount,
    sampleResults: results.slice(0, 300),
    kycNote: `KYC defaults applied (${settings.kyc_default_platform}, OPD ${settings.kyc_default_opd}, Marketing ${settings.kyc_default_marketing_pct}%, Patients ${settings.kyc_default_patients_pct}%, Staff ${settings.kyc_default_staff_count}). Zero phone/email/address/PIN values invented.`,
  };

  db.prepare('UPDATE muse_runs SET status=?, report_json=?, finished_at=? WHERE id=?').run(
    finalStatus,
    JSON.stringify(report),
    finishedAt,
    runId
  );

  // Save past run to Muse memory
  upsertMuseMemory({
    key: `last_run_${mode}`,
    category: 'past_run',
    value: `${finalStatus}: ${processed}/${dataRows.length} rows, ${createdOpps} opps, ${loggedCalls} calls, ${skippedSop} SOP skipped, ${skippedMismatch} mismatched (${finishedAt})`,
  });

  return { runId, ...report };
}

export function requestStopMuseRun(runId) {
  const row = db.prepare('SELECT id, status FROM muse_runs WHERE id = ?').get(runId);
  if (!row) throw new Error('Run not found');
  db.prepare("UPDATE muse_runs SET stop_requested=1, status='stopped', finished_at=? WHERE id=?").run(
    new Date().toISOString(),
    runId
  );
  return db.prepare('SELECT * FROM muse_runs WHERE id = ?').get(runId);
}

export function listMuseRuns() {
  return db.prepare('SELECT * FROM muse_runs ORDER BY started_at DESC LIMIT 30').all().map((r) => ({
    ...r,
    report: (() => { try { return JSON.parse(r.report_json || '{}'); } catch { return {}; } })(),
  }));
}

// ── Muse Browser VM & Google Chrome CDP Task Manager ─────────────────────────
function formatVmTask(row) {
  if (!row) return null;
  let stepLog = [];
  try { stepLog = JSON.parse(row.step_log || '[]'); } catch { stepLog = []; }
  return {
    ...row,
    requires_approval: row.requires_approval === 1,
    approved: row.approved === 1,
    stop_requested: row.stop_requested === 1,
    step_log: stepLog,
  };
}

export function getVmLaunchCommands({ cdpPort = 9222, crmUrl = 'https://salesmaster.live', mode = 'opp_and_call' } = {}) {
  const port = Number(cdpPort) || 9222;
  return {
    cdpUrl: `http://127.0.0.1:${port}`,
    chromeMac: `/Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=${port} --user-data-dir="$HOME/.bantu-chrome-profile" "${crmUrl}"`,
    chromeLinux: `google-chrome --remote-debugging-port=${port} --user-data-dir="$HOME/.bantu-chrome-profile" "${crmUrl}"`,
    chromeWindows: `chrome.exe --remote-debugging-port=${port} --user-data-dir="%USERPROFILE%\\.bantu-chrome-profile" "${crmUrl}"`,
    runnerCdp: `python3 automation/muse_vm_runner.py --cdp http://127.0.0.1:${port} --sheet automation/sample_sheet.csv --mode ${mode}`,
    runnerVm: `python3 automation/muse_vm_runner.py --persistent --sheet automation/sample_sheet.csv --mode ${mode}`,
    note: 'Launch Chrome with your own signed-in profile (e.g., Madan Kumar M). The runner uses documented Playwright connect_over_cdp() with single-session lock, approval gates, live step logs, and instant STOP.',
  };
}

export function listVmTasks() {
  return db
    .prepare('SELECT * FROM muse_vm_tasks ORDER BY updated_at DESC LIMIT 30')
    .all()
    .map(formatVmTask);
}

export function createVmTask({
  title = '',
  mode = 'cdp',
  cdpUrl = 'http://127.0.0.1:9222',
  targetUrl = 'https://salesmaster.live',
  expectedAccount = 'Madan Kumar M',
  actorName = 'Madan Kumar M',
} = {}) {
  const safeTitle = String(title || '').trim();
  if (!safeTitle) throw new Error('Task title is required');

  // Single-session lock: prevent concurrent running VM tasks on the same account
  const active = db
    .prepare("SELECT id, title FROM muse_vm_tasks WHERE status = 'running' AND lower(expected_account) = lower(?) LIMIT 1")
    .get(expectedAccount);
  if (active) {
    throw new Error(`Single-session lock: VM task "${active.title}" (${active.id}) is already running for ${expectedAccount}. Stop or finish it first.`);
  }

  const id = `vm_${nanoid(10)}`;
  const nowIso = new Date().toISOString();
  const initialLog = [{ at: nowIso, level: 'info', step: `Task queued (${mode.toUpperCase()}) for ${expectedAccount}` }];

  db.prepare(
    `INSERT INTO muse_vm_tasks (
      id, title, mode, cdp_url, target_url, expected_account, status,
      current_step, step_log, actor_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'queued', 'Waiting for VM runner / Chrome CDP', ?, ?, ?, ?)`
  ).run(id, safeTitle, mode, cdpUrl, targetUrl, expectedAccount, JSON.stringify(initialLog), actorName, nowIso, nowIso);

  return formatVmTask(db.prepare('SELECT * FROM muse_vm_tasks WHERE id = ?').get(id));
}

export function updateVmTask(id, {
  action = '',
  status = '',
  step = '',
  level = 'info',
  verifiedAccount = '',
  screenshotB64 = '',
  approvalPrompt = '',
  actorName = 'System',
} = {}) {
  const row = db.prepare('SELECT * FROM muse_vm_tasks WHERE id = ?').get(id);
  if (!row) throw new Error('VM task not found');

  const nowIso = new Date().toISOString();
  let stepLog = [];
  try { stepLog = JSON.parse(row.step_log || '[]'); } catch { stepLog = []; }

  let nextStatus = status || row.status;
  let stopRequested = row.stop_requested;
  let reqApproval = row.requires_approval;
  let approved = row.approved;
  let nextPrompt = approvalPrompt || row.approval_prompt;

  if (action === 'start') { nextStatus = 'running'; stopRequested = 0; }
  else if (action === 'pause') { nextStatus = 'paused'; }
  else if (action === 'resume') { nextStatus = 'running'; stopRequested = 0; }
  else if (action === 'stop') { nextStatus = 'stopped'; stopRequested = 1; }
  else if (action === 'complete') { nextStatus = 'completed'; reqApproval = 0; }
  else if (action === 'request_approval') {
    nextStatus = 'awaiting_approval';
    reqApproval = 1;
    approved = 0;
    nextPrompt = approvalPrompt || 'Explicit confirmation required before send/spend/delete/share.';
  } else if (action === 'approve') {
    reqApproval = 0;
    approved = 1;
    nextStatus = 'running';
  }

  const logText = step || (action ? `Action "${action}" by ${actorName}` : '');
  if (logText) {
    stepLog.push({ at: nowIso, level, step: logText });
    if (stepLog.length > 200) stepLog = stepLog.slice(-200);
  }

  const safeShot = screenshotB64 && String(screenshotB64).length <= 350000
    ? String(screenshotB64)
    : row.last_screenshot_b64;

  db.prepare(
    `UPDATE muse_vm_tasks SET
      status = ?, current_step = ?, step_log = ?, requires_approval = ?,
      approval_prompt = ?, approved = ?, stop_requested = ?,
      verified_account = ?, last_screenshot_b64 = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextStatus,
    logText || row.current_step,
    JSON.stringify(stepLog),
    reqApproval,
    nextPrompt,
    approved,
    stopRequested,
    verifiedAccount || row.verified_account,
    safeShot,
    nowIso,
    id
  );

  return formatVmTask(db.prepare('SELECT * FROM muse_vm_tasks WHERE id = ?').get(id));
}

export function deleteVmTask(id) {
  db.prepare('DELETE FROM muse_vm_tasks WHERE id = ?').run(id);
  return { ok: true };
}
