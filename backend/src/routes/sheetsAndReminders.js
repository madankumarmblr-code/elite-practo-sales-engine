import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { authRequired, requirePermission } from '../auth/middleware.js';
import { persistDurableDbNow } from '../services/dbSnapshot.js';
import { recordAuditLog } from '../services/auditLogger.js';
import {
  getAlertChannelsStatus,
  dispatchMultiChannelAlert,
  sendSlackAlert,
  sendGmailAlert,
  sendWhatsAppAlert,
} from '../services/alertDispatcher.js';
import {
  normalizeGoogleSheetCsvUrl,
  syncUserSheet,
  getSheetsOverview,
} from '../services/userSheetsService.js';

const now = () => new Date().toISOString();

function formatReminder(r) {
  return {
    ...r,
    channels: (() => { try { return JSON.parse(r.channels || '["in_app"]'); } catch { return ['in_app']; } })(),
    sent_channels: (() => { try { return JSON.parse(r.sent_channels || '[]'); } catch { return []; } })(),
  };
}

export function registerSheetsAndRemindersRoutes(app) {
  // ── User-Wise / Order-Wise / Name-Wise Google Sheets ───────────────────────
  app.get('/api/user-sheets', authRequired, requirePermission('leads:read'), (_req, res) => {
    const rows = db.prepare(`
      SELECT id, name, owner_user_id, owner_name, order_id, sheet_url, category_default,
             auto_sync, column_map, last_synced_at, row_count, last_error, created_by, created_at, updated_at
      FROM user_google_sheets
      ORDER BY lower(owner_name) ASC, lower(order_id) ASC, lower(name) ASC
    `).all();
    res.json(rows.map((r) => ({ ...r, column_map: (() => { try { return JSON.parse(r.column_map || '{}'); } catch { return {}; } })() })));
  });

  app.get('/api/user-sheets/overview', authRequired, requirePermission('leads:read'), (req, res) => {
    const { groupBy = 'user', user = '', category = '', pipeline = '', search = '' } = req.query;
    const overview = getSheetsOverview({
      groupBy: String(groupBy),
      userFilter: String(user),
      categoryFilter: String(category),
      pipelineFilter: String(pipeline),
      search: String(search),
    });
    res.json(overview);
  });

  app.post('/api/user-sheets', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const sheetUrl = normalizeGoogleSheetCsvUrl(b.sheetUrl || b.sheet_url || '');
    if (!name || !sheetUrl) {
      return res.status(400).json({ error: 'Sheet name and Google Sheet URL are required' });
    }

    const id = `gs_${nanoid(10)}`;
    const ts = now();
    let ownerName = String(b.ownerName || b.owner_name || 'Unassigned').trim();
    const ownerUserId = String(b.ownerUserId || b.owner_user_id || '').trim();
    if (ownerUserId && ownerName === 'Unassigned') {
      const u = db.prepare('SELECT name FROM users WHERE id = ?').get(ownerUserId);
      if (u?.name) ownerName = u.name;
    }

    db.prepare(`
      INSERT INTO user_google_sheets (
        id, name, owner_user_id, owner_name, order_id, sheet_url, category_default,
        auto_sync, column_map, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      ownerUserId,
      ownerName,
      String(b.orderId || b.order_id || '').trim(),
      sheetUrl,
      String(b.categoryDefault || b.category_default || 'General').trim(),
      b.autoSync === false ? 0 : 1,
      JSON.stringify(b.columnMap || b.column_map || {}),
      req.user?.name || 'Admin',
      ts,
      ts
    );

    let syncResult = null;
    if (b.syncNow !== false) {
      try {
        syncResult = await syncUserSheet(id, { upsertLeads: b.upsertLeads !== false });
      } catch (err) {
        syncResult = { ok: false, error: err.message };
      }
    }

    recordAuditLog({
      req,
      action: 'user_sheet.create',
      entityType: 'user_google_sheet',
      entityId: id,
      details: `Connected Google Sheet "${name}" for ${ownerName}`,
    });
    await persistDurableDbNow({ force: true });

    const created = db.prepare(`
      SELECT id, name, owner_user_id, owner_name, order_id, sheet_url, category_default,
             auto_sync, column_map, last_synced_at, row_count, last_error, created_by, created_at, updated_at
      FROM user_google_sheets WHERE id = ?
    `).get(id);
    res.status(201).json({ sheet: created, syncResult });
  });

  app.post('/api/user-sheets/:id/sync', authRequired, requirePermission('leads:write'), async (req, res) => {
    try {
      const upsertLeads = req.body?.upsertLeads !== false;
      const result = await syncUserSheet(req.params.id, { upsertLeads });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/user-sheets/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    const existing = db.prepare('SELECT id, name FROM user_google_sheets WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Sheet not found' });
    db.prepare('DELETE FROM user_google_sheets WHERE id = ?').run(req.params.id);
    await persistDurableDbNow({ force: true });
    res.json({ ok: true, id: req.params.id });
  });

  // ── User Reminders & Scheduled Senders ─────────────────────────────────────
  app.get('/api/reminders', authRequired, requirePermission('leads:read'), (req, res) => {
    const { userId = '', status = '', category = '' } = req.query;
    let query = 'SELECT * FROM user_reminders WHERE 1=1';
    const params = [];
    if (userId && userId !== 'all') {
      query += ' AND (user_id = ? OR lower(user_name) = ?)';
      params.push(userId, String(userId).toLowerCase());
    }
    if (status && status !== 'all') {
      query += ' AND status = ?';
      params.push(status);
    }
    if (category && category !== 'all') {
      query += ' AND lower(category) = ?';
      params.push(String(category).toLowerCase());
    }
    query += ' ORDER BY due_at ASC, created_at DESC LIMIT 200';
    const rows = db.prepare(query).all(...params).map(formatReminder);
    res.json({ reminders: rows });
  });

  app.post('/api/reminders', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Reminder title is required' });

    const id = `rem_${nanoid(10)}`;
    const ts = now();
    let userId = String(b.userId || b.user_id || req.user?.id || '').trim();
    let userName = String(b.userName || b.user_name || req.user?.name || 'Unassigned').trim();
    if (userId) {
      const u = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
      if (u?.name) userName = u.name;
    }

    const dueAt = String(b.dueAt || b.due_at || new Date(Date.now() + 3600 * 1000).toISOString());
    const channels = Array.isArray(b.channels) && b.channels.length > 0 ? b.channels : ['in_app'];

    db.prepare(`
      INSERT INTO user_reminders (
        id, user_id, user_name, lead_id, order_id, title, message, category,
        pipeline_stage, product_line, due_at, channels, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      id,
      userId,
      userName,
      String(b.leadId || b.lead_id || ''),
      String(b.orderId || b.order_id || ''),
      title,
      String(b.message || ''),
      String(b.category || 'Follow-Up'),
      String(b.pipelineStage || b.pipeline_stage || ''),
      String(b.productLine || b.product_line || ''),
      dueAt,
      JSON.stringify(channels),
      ts,
      ts
    );

    let dispatchResult = null;
    if (b.sendImmediately) {
      dispatchResult = await dispatchMultiChannelAlert({
        channels,
        userId,
        userName,
        toEmail: b.toEmail || '',
        toPhone: b.toPhone || '',
        slackChannel: b.slackChannel || '',
        title: `⏰ Reminder: ${title}`,
        message: b.message || title,
        fields: [
          { label: 'Assigned User', value: userName },
          { label: 'Category', value: b.category || 'Follow-Up' },
          ...(b.pipelineStage ? [{ label: 'Pipeline', value: b.pipelineStage }] : []),
          ...(b.productLine ? [{ label: 'Line', value: b.productLine }] : []),
          ...(b.orderId ? [{ label: 'Order', value: b.orderId }] : []),
        ],
      });
      const sentChannels = Object.entries(dispatchResult.results).filter(([, r]) => r?.ok).map(([k]) => k);
      db.prepare("UPDATE user_reminders SET status='sent', sent_channels=?, last_sent_at=?, updated_at=? WHERE id=?")
        .run(JSON.stringify(sentChannels), ts, ts, id);
    }

    await persistDurableDbNow({ force: true });
    const row = db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(id);
    res.status(201).json({ reminder: formatReminder(row), dispatchResult });
  });

  app.patch('/api/reminders/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    const existing = db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Reminder not found' });
    const b = req.body || {};
    const ts = now();
    db.prepare(`
      UPDATE user_reminders SET
        title=?, message=?, category=?, due_at=?, status=?, channels=?, updated_at=?
      WHERE id=?
    `).run(
      b.title ?? existing.title,
      b.message ?? existing.message,
      b.category ?? existing.category,
      b.dueAt ?? b.due_at ?? existing.due_at,
      b.status ?? existing.status,
      Array.isArray(b.channels) ? JSON.stringify(b.channels) : existing.channels,
      ts,
      existing.id
    );
    await persistDurableDbNow({ force: true });
    res.json({ reminder: formatReminder(db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(existing.id)) });
  });

  app.post('/api/reminders/:id/send', authRequired, requirePermission('leads:write'), async (req, res) => {
    const rem = db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(req.params.id);
    if (!rem) return res.status(404).json({ error: 'Reminder not found' });

    const channels = Array.isArray(req.body?.channels) && req.body.channels.length > 0
      ? req.body.channels
      : JSON.parse(rem.channels || '["in_app"]');

    const dispatch = await dispatchMultiChannelAlert({
      channels,
      userId: rem.user_id,
      userName: rem.user_name,
      toEmail: req.body?.toEmail || '',
      toPhone: req.body?.toPhone || '',
      slackChannel: req.body?.slackChannel || '',
      title: `⏰ Reminder (${rem.category}): ${rem.title}`,
      message: rem.message || `Follow-up due for ${rem.user_name}`,
      fields: [
        { label: 'Assigned User', value: rem.user_name },
        { label: 'Category', value: rem.category },
        ...(rem.pipeline_stage ? [{ label: 'Pipeline', value: rem.pipeline_stage }] : []),
        ...(rem.product_line ? [{ label: 'Line', value: rem.product_line }] : []),
        ...(rem.order_id ? [{ label: 'Order ID', value: rem.order_id }] : []),
      ],
    });

    const ts = now();
    const sentChannels = Object.entries(dispatch.results).filter(([, r]) => r?.ok).map(([k]) => k);
    db.prepare("UPDATE user_reminders SET status='sent', sent_channels=?, last_sent_at=?, updated_at=? WHERE id=?")
      .run(JSON.stringify(sentChannels), ts, ts, rem.id);
    await persistDurableDbNow({ force: true });

    res.json({ ok: true, reminder: formatReminder(db.prepare('SELECT * FROM user_reminders WHERE id = ?').get(rem.id)), ...dispatch });
  });

  app.post('/api/reminders/dispatch-due', authRequired, requirePermission('leads:write'), async (_req, res) => {
    const due = db.prepare("SELECT * FROM user_reminders WHERE status = 'pending' AND due_at <= ? ORDER BY due_at ASC LIMIT 50").all(now());
    const outcomes = [];
    const ts = now();
    for (const rem of due) {
      const channels = (() => { try { return JSON.parse(rem.channels || '["in_app"]'); } catch { return ['in_app']; } })();
      const dispatch = await dispatchMultiChannelAlert({
        channels,
        userId: rem.user_id,
        userName: rem.user_name,
        title: `⏰ Due Reminder: ${rem.title}`,
        message: rem.message || rem.title,
        fields: [
          { label: 'Assigned User', value: rem.user_name },
          { label: 'Category', value: rem.category },
        ],
      });
      const sentChannels = Object.entries(dispatch.results).filter(([, r]) => r?.ok).map(([k]) => k);
      db.prepare("UPDATE user_reminders SET status='sent', sent_channels=?, last_sent_at=?, updated_at=? WHERE id=?")
        .run(JSON.stringify(sentChannels), ts, ts, rem.id);
      outcomes.push({ id: rem.id, title: rem.title, results: dispatch.results });
    }
    await persistDurableDbNow({ force: true });
    res.json({ ok: true, dispatchedCount: outcomes.length, outcomes });
  });

  app.delete('/api/reminders/:id', authRequired, requirePermission('leads:write'), async (req, res) => {
    db.prepare('DELETE FROM user_reminders WHERE id = ?').run(req.params.id);
    await persistDurableDbNow({ force: true });
    res.json({ ok: true });
  });

  // ── Multi-Channel Alerts (Slack, WhatsApp, Gmail, In-App) ──────────────────
  app.get('/api/alerts/channels', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json(getAlertChannelsStatus());
  });

  app.post('/api/alerts/send', authRequired, requirePermission('leads:write'), async (req, res) => {
    const b = req.body || {};
    const channels = Array.isArray(b.channels) && b.channels.length > 0 ? b.channels : ['in_app'];
    const dispatch = await dispatchMultiChannelAlert({
      channels,
      userId: b.userId || '',
      userName: b.userName || '',
      toEmail: b.toEmail || '',
      toPhone: b.toPhone || '',
      slackChannel: b.slackChannel || '',
      title: b.title || 'Practo Sales Alert',
      message: b.message || '',
      fields: Array.isArray(b.fields) ? b.fields : [],
      link: b.link || '',
      type: b.type || 'info',
    });
    await persistDurableDbNow({ force: true });
    res.json({ ok: true, ...dispatch });
  });

  app.post('/api/alerts/test-channel', authRequired, requirePermission('api_integrations:read'), async (req, res) => {
    const { channel, toEmail, toPhone, slackChannel, webhookUrl } = req.body || {};
    try {
      if (channel === 'slack') {
        const result = await sendSlackAlert({
          title: '⚡ Practo Sales AI — Slack Connection Verified',
          message: 'Test alert sent from Elite Practo Sales Engine.',
          channel: slackChannel,
          webhookUrl,
        });
        return res.json({ success: true, ...result });
      }
      if (channel === 'gmail' || channel === 'email') {
        const result = await sendGmailAlert({
          to: toEmail,
          subject: 'Practo Sales AI — Gmail Alert Test',
          text: 'Your Gmail / SMTP alert sender is configured and operational.',
        });
        return res.json({ success: true, ...result });
      }
      if (channel === 'whatsapp') {
        const result = await sendWhatsAppAlert({
          toPhone,
          message: '⚡ Practo Sales AI: Test WhatsApp alert verified!',
        });
        return res.json({ success: true, ...result });
      }
      return res.status(400).json({ success: false, message: `Unsupported channel: ${channel}` });
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
  });
}
