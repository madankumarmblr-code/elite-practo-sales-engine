import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { authRequired, requirePermission } from '../auth/middleware.js';
import { persistDurableDbNow } from '../services/dbSnapshot.js';
import { getBantuSettingsMasked, saveBantuSettings, getBantuSettingsInternal } from '../services/bantuSettingsService.js';
import { fetchRedashQuery, getRedashStatus } from '../services/redashService.js';
import {
  SLOT_BLOCKING_RULES,
  listSlotBlocks,
  createSlotBlock,
  updateSlotBlockStatus,
  evaluateSlotBlockRules,
  releaseExpiredBlocks,
} from '../services/slotBlockingEngine.js';
import {
  classifyUfr,
  checkSopEligibility,
  getUfrDashboard,
  getRoiOneSide,
  getSlotHeatmap,
} from '../services/ufrAndRoiService.js';
import {
  MUSE_SKILLS,
  getDailyBriefing,
  listMuseMemory,
  upsertMuseMemory,
  deleteMuseMemory,
  runMuseChat,
  runSheetAutomation,
  requestStopMuseRun,
  listMuseRuns,
  getVmLaunchCommands,
  listVmTasks,
  createVmTask,
  updateVmTask,
  deleteVmTask,
} from '../services/museAgentService.js';
import { getNvidiaCredentials, generateApproachPlan, extractMeetingActions } from '../services/aiAssist.js';

const now = () => new Date().toISOString();

function toCsvCell(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function registerBantuRoutes(app) {
  // ── 1. Bantu Settings & Encrypted Vault ───────────────────────────────────
  app.get('/api/bantu/settings', authRequired, requirePermission('api_integrations:read'), (_req, res) => {
    res.json(getBantuSettingsMasked());
  });

  app.put('/api/bantu/settings', authRequired, requirePermission('api_integrations:write'), async (req, res) => {
    try {
      const updated = saveBantuSettings(req.body || {}, req.user?.name || 'Admin');
      await persistDurableDbNow({ force: true });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ── 2. Redash Live Queries (4328, 27314, 27313) ───────────────────────────
  app.get('/api/bantu/redash/status', authRequired, requirePermission('leads:read'), async (_req, res) => {
    res.json(await getRedashStatus());
  });

  app.get('/api/bantu/redash/:queryKey', authRequired, requirePermission('leads:read'), async (req, res) => {
    const key = req.params.queryKey;
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const force = req.query.force === 'true';
    const result = await fetchRedashQuery(key, { force, format });
    res.status(result.ok ? 200 : 502).json(result);
  });

  // ── 3. Amoga Superset Dashboard Status ────────────────────────────────────
  app.get('/api/bantu/amoga/status', authRequired, requirePermission('leads:read'), (_req, res) => {
    const s = getBantuSettingsInternal();
    res.json({
      dashboards: [
        { key: 'hunting', name: 'Reach Hunting Dashboard', url: s.amoga_dashboard_hunting_url },
        { key: 'outcomes', name: 'Prime/Reach Activity & Demo Outcomes', url: s.amoga_dashboard_outcomes_url },
      ],
      authConfigured: Boolean(s.amoga_session_cookie || s.amoga_api_token),
      note: 'Amoga Superset redirects unauthenticated API calls to login. Configure session cookie/token in Bantu Settings & Vault or use Playwright persistent session (Madan Kumar M).',
    });
  });

  // ── 3b. Google Calendar Event Link Generator (Zero-OAuth + .ics) ─────────
  app.get('/api/bantu/calendar/event-link', authRequired, (req, res) => {
    const { title = 'Practo Follow-Up Demo', start = '', durationMin = 30, details = '', location = '' } = req.query;
    const startDt = start ? new Date(String(start)) : new Date(Date.now() + 3600 * 1000);
    const endDt = new Date(startDt.getTime() + (Number(durationMin) || 30) * 60000);
    const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: String(title),
      dates: `${fmt(startDt)}/${fmt(endDt)}`,
      details: String(details || 'Scheduled from Bantu SalesMaster'),
      location: String(location || ''),
    });
    res.json({
      googleCalendarUrl: `https://calendar.google.com/calendar/render?${params.toString()}`,
      startIso: startDt.toISOString(),
      endIso: endDt.toISOString(),
    });
  });

  // ── 4. Opportunities CRUD + Kanban + Warrior Filters + CSV ────────────────
  app.get('/api/bantu/opportunities', authRequired, requirePermission('leads:read'), (req, res) => {
    const { stage, owner, city, zone, product, ufrStatus, q, limit = 200 } = req.query;
    let sql = 'SELECT * FROM opportunities WHERE 1=1';
    const params = [];
    if (stage) { sql += ' AND stage = ?'; params.push(stage); }
    if (owner) { sql += ' AND lower(owner_name) LIKE lower(?)'; params.push(`%${owner}%`); }
    if (city) { sql += ' AND lower(city) = lower(?)'; params.push(city); }
    if (zone) { sql += ' AND lower(zone) LIKE lower(?)'; params.push(`%${zone}%`); }
    if (product) { sql += ' AND lower(product) LIKE lower(?)'; params.push(`%${product}%`); }
    if (ufrStatus) { sql += ' AND ufr_status = ?'; params.push(ufrStatus); }
    if (q) {
      sql += ' AND (lower(clinic_name) LIKE lower(?) OR lower(fab_id) LIKE lower(?) OR lower(doctor_name) LIKE lower(?) OR lower(keyword) LIKE lower(?))';
      const lk = `%${q}%`;
      params.push(lk, lk, lk, lk);
    }
    sql += ' ORDER BY updated_at DESC LIMIT ?';
    params.push(Math.min(Number(limit) || 200, 500));
    const items = db.prepare(sql).all(...params);
    const totalMrr = items.reduce((a, r) => a + (Number(r.mrr) || 0), 0);
    res.json({ items, count: items.length, totalMrr });
  });

  app.post('/api/bantu/opportunities/check-sop', authRequired, requirePermission('leads:read'), (req, res) => {
    res.json(checkSopEligibility(req.body || {}));
  });

  app.post('/api/bantu/opportunities', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    if (!b.clinic_name) return res.status(400).json({ error: 'clinic_name is required' });
    const settings = getBantuSettingsInternal();
    const product = b.product || settings.opp_default_product;
    const sop = b.bypassSop ? { eligible: true, reason: 'Manual override' } : checkSopEligibility({
      fabId: b.fab_id,
      clinicName: b.clinic_name,
      product,
    });
    if (!sop.eligible && !b.force) {
      return res.status(409).json({ error: sop.reason, sop });
    }
    const id = nanoid();
    const ts = now();
    const ufrStatus = b.subscription_end_date ? classifyUfr(b.subscription_end_date).bucket : (b.ufr_status || 'Non-UFR');
    db.prepare(
      `INSERT INTO opportunities (
        id, fab_id, lead_id, clinic_name, doctor_name, product, slot_position, city, zone, locality,
        keyword, mrr, stage, interest_score, video_shoot_by, pipeline, proposal_id, order_status,
        ufr_status, source, owner_user_id, owner_name, sop_checked_at, sop_blocked_reason,
        comments, next_follow_up_at, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, b.fab_id || '', b.lead_id || '', b.clinic_name.trim(), b.doctor_name || '',
      product, String(b.slot_position || '1'), b.city || '', b.zone || '', b.locality || '',
      b.keyword || '', Number(b.mrr) || 0, b.stage || settings.opp_default_stage,
      Math.max(1, Math.min(10, Number(b.interest_score ?? settings.opp_default_interest))),
      b.video_shoot_by || settings.opp_default_video_by, b.pipeline || settings.opp_default_pipeline,
      b.proposal_id || '', b.order_status || '', ufrStatus, b.source || settings.opp_default_source,
      req.user?.id || '', b.owner_name || req.user?.name || '', ts, sop.eligible ? '' : sop.reason,
      b.comments || '', b.next_follow_up_at || '', req.user?.name || '', ts, ts
    );
    await persistDurableDbNow();
    res.status(201).json(db.prepare('SELECT * FROM opportunities WHERE id = ?').get(id));
  });

  app.put('/api/bantu/opportunities/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    const existing = db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Opportunity not found' });
    const b = req.body || {};
    const ts = now();
    const fields = ['fab_id', 'clinic_name', 'doctor_name', 'product', 'slot_position', 'city', 'zone', 'locality', 'keyword', 'mrr', 'stage', 'interest_score', 'video_shoot_by', 'pipeline', 'proposal_id', 'order_status', 'ufr_status', 'owner_name', 'comments', 'next_follow_up_at'];
    const sets = [];
    const params = [];
    for (const f of fields) {
      if (b[f] !== undefined) { sets.push(`${f} = ?`); params.push(b[f]); }
    }
    if (!sets.length) return res.json(existing);
    sets.push('updated_at = ?');
    params.push(ts, req.params.id);
    db.prepare(`UPDATE opportunities SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    await persistDurableDbNow();
    res.json(db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id));
  });

  app.delete('/api/bantu/opportunities/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    db.prepare('DELETE FROM opportunities WHERE id = ?').run(req.params.id);
    await persistDurableDbNow();
    res.json({ ok: true });
  });

  app.get('/api/bantu/opportunities-export.csv', authRequired, requirePermission('leads:read'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM opportunities ORDER BY updated_at DESC').all();
    const cols = ['fab_id', 'clinic_name', 'doctor_name', 'product', 'slot_position', 'city', 'zone', 'locality', 'keyword', 'mrr', 'stage', 'interest_score', 'video_shoot_by', 'pipeline', 'order_status', 'ufr_status', 'owner_name', 'created_at'];
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => toCsvCell(r[c])).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="bantu-opportunities.csv"');
    res.send(csv);
  });

  // ── 5. Structured Call Logs CRUD ──────────────────────────────────────────
  app.get('/api/bantu/call-logs', authRequired, requirePermission('leads:read'), (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 200, 500);
    const items = db.prepare('SELECT * FROM call_logs ORDER BY created_at DESC LIMIT ?').all(limit);
    res.json({ items, count: items.length });
  });

  app.post('/api/bantu/call-logs', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    const settings = getBantuSettingsInternal();
    const id = nanoid();
    const ts = now();
    db.prepare(
      `INSERT INTO call_logs (
        id, lead_id, fab_id, opportunity_id, clinic_name, doctor_name, product, call_type,
        disposition, agenda, stage, mrr, pipeline, comments, status, direction,
        duration_sec, next_follow_up_at, audio_url, transcript, doctor_sentiment,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, b.lead_id || null, b.fab_id || '', b.opportunity_id || '', b.clinic_name || '', b.doctor_name || '',
      b.product || settings.opp_default_product, b.call_type || settings.call_default_type,
      b.disposition || '', b.agenda || settings.call_default_agenda, b.stage || settings.opp_default_stage,
      Number(b.mrr) || 0, b.pipeline || settings.call_default_pipeline, b.comments || settings.call_default_comments,
      b.status || b.outcome || 'completed', b.direction || 'outbound',
      Number(b.duration_sec) || 0, b.next_follow_up_at || '', b.audio_url || '',
      b.transcript || '', b.doctor_sentiment || 'neutral', req.user?.name || '', ts, ts
    );
    await persistDurableDbNow();
    res.status(201).json(db.prepare('SELECT * FROM call_logs WHERE id = ?').get(id));
  });

  // ── 6. Slot Blocking (Exact 8 Rules) + Cooling ────────────────────────────
  app.get('/api/bantu/slot-blocks/rules', authRequired, (_req, res) => {
    res.json({ rules: SLOT_BLOCKING_RULES, settings: getBantuSettingsMasked().settings });
  });

  app.get('/api/bantu/slot-blocks', authRequired, requirePermission('leads:read'), (req, res) => {
    const items = listSlotBlocks(req.query || {});
    res.json({ items, count: items.length });
  });

  app.post('/api/bantu/slot-blocks/evaluate', authRequired, requirePermission('leads:read'), (req, res) => {
    res.json(evaluateSlotBlockRules(req.body || {}));
  });

  app.post('/api/bantu/slot-blocks', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const result = createSlotBlock(req.body || {}, req.user?.name || 'User');
      await persistDurableDbNow();
      res.status(201).json(result);
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/bantu/slot-blocks/:id/action', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const updated = updateSlotBlockStatus(req.params.id, req.body || {}, req.user?.name || 'Admin');
      await persistDurableDbNow();
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/bantu/slot-blocks/release-expired', authRequired, requirePermission('leads:write'), async (_req, res) => {
    const result = releaseExpiredBlocks();
    await persistDurableDbNow();
    res.json(result);
  });

  // ── 7. UFR Dashboard & ROI One Side & Heatmap ─────────────────────────────
  app.get('/api/bantu/ufr', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      res.json(await getUfrDashboard(req.query || {}));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/bantu/roi-one-side', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      res.json(await getRoiOneSide(req.query || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/bantu/heatmap', authRequired, requirePermission('leads:read'), async (_req, res) => {
    res.json(await getSlotHeatmap());
  });

  // ── 8. Exclusion List / Opt-Out ───────────────────────────────────────────
  app.get('/api/bantu/exclusions', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json({ items: db.prepare('SELECT * FROM exclusion_list ORDER BY created_at DESC').all() });
  });

  app.post('/api/bantu/exclusions', authRequired, requirePermission('leads:write'), async (req, res) => {
    const { kind = 'phone', value, reason = '' } = req.body || {};
    if (!value) return res.status(400).json({ error: 'value is required' });
    const id = nanoid();
    try {
      db.prepare('INSERT INTO exclusion_list (id, kind, value, reason, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id, kind, String(value).trim(), reason, req.user?.name || '', now()
      );
      await persistDurableDbNow();
      res.status(201).json(db.prepare('SELECT * FROM exclusion_list WHERE id = ?').get(id));
    } catch (err) {
      res.status(409).json({ error: 'Already in exclusion list' });
    }
  });

  app.delete('/api/bantu/exclusions/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    db.prepare('DELETE FROM exclusion_list WHERE id = ?').run(req.params.id);
    await persistDurableDbNow();
    res.json({ ok: true });
  });

  // ── 9. Multi-Channel Campaigns ────────────────────────────────────────────
  app.get('/api/bantu/campaigns', authRequired, requirePermission('leads:read'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM campaigns ORDER BY updated_at DESC').all().map((r) => ({
      ...r,
      channels: (() => { try { return JSON.parse(r.channels || '[]'); } catch { return []; } })(),
      ab_variants: (() => { try { return JSON.parse(r.ab_variants || '[]'); } catch { return []; } })(),
    }));
    res.json({ items: rows });
  });

  app.post('/api/bantu/campaigns', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ error: 'Campaign name is required' });
    const id = nanoid();
    const ts = now();
    db.prepare(
      `INSERT INTO campaigns (id, name, channels, segment, status, ab_variants, template_body, schedule_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, b.name.trim(), JSON.stringify(b.channels || ['whatsapp']), b.segment || '',
      b.status || 'draft', JSON.stringify(b.ab_variants || []), b.template_body || '',
      b.schedule_at || '', req.user?.name || '', ts, ts
    );
    await persistDurableDbNow();
    res.status(201).json(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id));
  });

  app.patch('/api/bantu/campaigns/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    const status = req.body?.status;
    if (!status) return res.status(400).json({ error: 'status is required' });
    db.prepare('UPDATE campaigns SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), req.params.id);
    await persistDurableDbNow();
    res.json(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id));
  });

  // ── 10. Muse AI Core (Chat, Skills, Memory, Briefing, Checkpointed Runs) ─
  app.get('/api/bantu/muse/skills', authRequired, (_req, res) => {
    res.json({ skills: MUSE_SKILLS });
  });

  app.get('/api/bantu/muse/briefing', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json(getDailyBriefing());
  });

  app.post('/api/bantu/muse/chat', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      res.json(await runMuseChat({
        prompt: req.body?.prompt || '',
        actorName: req.user?.name || 'User',
        useNemotron: req.body?.useNemotron !== false,
      }));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── 11. NVIDIA Nemotron 3 Ultra Bantu Features (Approach, Objections, Notes) ─
  app.get('/api/bantu/nemotron/status', authRequired, (_req, res) => {
    const c = getNvidiaCredentials();
    res.json({
      configured: Boolean(c.apiKey),
      provider: 'nvidia_nemotron',
      model: c.model,
      endpoint: 'https://integrate.api.nvidia.com/v1',
    });
  });

  app.post('/api/bantu/nemotron/approach', authRequired, requirePermission('leads:read'), async (req, res) => {
    try {
      res.json(await generateApproachPlan(req.body || {}));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/bantu/nemotron/meeting-notes', authRequired, requirePermission('leads:read'), async (req, res) => {
    const { notes, clinicName } = req.body || {};
    if (!notes || !String(notes).trim()) return res.status(400).json({ error: 'notes are required' });
    try {
      res.json(await extractMeetingActions({ notes, clinicName }));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/bantu/muse/memory', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json({ items: listMuseMemory() });
  });

  app.post('/api/bantu/muse/memory', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const item = upsertMuseMemory(req.body || {});
      await persistDurableDbNow();
      res.status(201).json(item);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/bantu/muse/memory/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    deleteMuseMemory(req.params.id);
    await persistDurableDbNow();
    res.json({ ok: true });
  });

  app.get('/api/bantu/muse/runs', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json({ items: listMuseRuns() });
  });

  app.post('/api/bantu/muse/runs/start', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const result = await runSheetAutomation({
        ...(req.body || {}),
        actorName: req.user?.name || 'Madan Kumar M',
      });
      await persistDurableDbNow();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/bantu/muse/runs/:id/stop', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const row = requestStopMuseRun(req.params.id);
      await persistDurableDbNow({ force: true });
      res.json(row);
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  });

  // ── 12. Muse Browser VM & Google Chrome CDP Runner ────────────────────────
  app.get('/api/bantu/muse/vm/commands', authRequired, (req, res) => {
    const port = Number(req.query.port) || 9222;
    const mode = String(req.query.mode || 'opp_and_call');
    const crmUrl = String(req.query.crmUrl || 'https://salesmaster.live');
    res.json({
      isServerless: Boolean(process.env.VERCEL),
      ...getVmLaunchCommands({ cdpPort: port, crmUrl, mode }),
    });
  });

  app.get('/api/bantu/muse/vm/tasks', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json({ items: listVmTasks() });
  });

  app.post('/api/bantu/muse/vm/tasks', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const task = createVmTask({
        ...(req.body || {}),
        actorName: req.user?.name || 'Madan Kumar M',
      });
      await persistDurableDbNow({ force: true });
      res.status(201).json(task);
    } catch (err) {
      res.status(409).json({ error: err.message });
    }
  });

  app.post('/api/bantu/muse/vm/tasks/:id/update', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const task = updateVmTask(req.params.id, {
        ...(req.body || {}),
        actorName: req.user?.name || 'System',
      });
      await persistDurableDbNow({ force: true });
      res.json(task);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/bantu/muse/vm/tasks/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    deleteVmTask(req.params.id);
    await persistDurableDbNow({ force: true });
    res.json({ ok: true });
  });

  app.get('/api/bantu/muse/runs/:id/export.csv', authRequired, requirePermission('leads:read'), (req, res) => {
    const row = db.prepare('SELECT * FROM muse_runs WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Run not found' });
    let report = {};
    try { report = JSON.parse(row.report_json || '{}'); } catch {}
    const items = report.sampleResults || [];
    const cols = ['row', 'fabId', 'clinicName', 'city', 'zone', 'keyword', 'slot', 'mrr', 'stage', 'oppCreatedDone', 'callLogDone', 'status', 'reason', 'existingStage', 'existingCreatedDate', 'existingCreatedBy', 'daysRemaining'];
    const headers = ['Row', 'Fab ID', 'Clinic Name', 'City', 'Zone', 'Speciality', 'Slot', 'MRR', 'Stage', 'Opportunity Created Done', 'Call Log Done', 'Status', 'Reason', 'Existing Stage', 'Created Date', 'Created By', 'Days Remaining'];
    const csv = [
      headers.join(','),
      ...items.map((r) => cols.map((c) => toCsvCell(r[c])).join(',')),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="bantu-run-${req.params.id}.csv"`);
    res.send(csv);
  });
}
