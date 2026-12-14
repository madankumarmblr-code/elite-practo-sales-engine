import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { authRequired, requirePermission } from '../auth/middleware.js';
import { reachInventoryService } from '../services/reachInventoryService.js';
import { logEvent } from '../services/logger.js';
import { recordAuditLog } from '../services/auditLogger.js';
import { persistDurableDbNow } from '../services/dbSnapshot.js';
import { nemotronChat } from '../services/aiAssist.js';

const now = () => new Date().toISOString();

export function registerProposalRoutes(app) {
  // ── Inventory Cascading Lookups ───────────────────────────────────────────
  app.get('/api/inventory/cities', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json(reachInventoryService.getCities());
  });

  app.get('/api/inventory/zones', authRequired, requirePermission('leads:read'), (req, res) => {
    const { city } = req.query;
    res.json(reachInventoryService.getZones(city));
  });

  app.get('/api/inventory/specialities', authRequired, requirePermission('leads:read'), (req, res) => {
    const { city, zone } = req.query;
    res.json(reachInventoryService.getSpecialities(city, zone));
  });

  app.get('/api/inventory/check', authRequired, requirePermission('leads:read'), (req, res) => {
    const { city, zone, speciality } = req.query;
    const slots = reachInventoryService.checkInventory({ city, zone, speciality });
    res.json(slots);
  });

  app.get('/api/inventory/search', authRequired, requirePermission('leads:read'), (req, res) => {
    const { city, zone, speciality, position, availableOnly, limit } = req.query;
    const results = reachInventoryService.searchInventory({
      city,
      zone,
      speciality,
      position,
      availableOnly: availableOnly === 'true' || availableOnly === '1',
      limit: Number(limit) || 100,
    });
    res.json(results);
  });

  app.get('/api/inventory/stats', authRequired, requirePermission('leads:read'), (_req, res) => {
    res.json(reachInventoryService.getStats());
  });

  app.get('/api/inventory/newly-opened', authRequired, requirePermission('leads:read'), (req, res) => {
    const { city, zone, speciality, limit } = req.query;
    const newlyOpened = reachInventoryService.getNewlyOpenedSlots({
      city,
      zone,
      speciality,
      limit: Number(limit) || 50,
    });
    res.json(newlyOpened);
  });

  // ── Sync Inventory from Live Google Sheet CSV ─────────────────────────────
  app.post('/api/inventory/sync', authRequired, requirePermission('leads:read'), async (req, res) => {
    const { url } = req.body || {};
    const result = await reachInventoryService.syncFromGoogleSheet(url);
    if (result.success) {
      logEvent({ type: 'info', category: 'inventory', message: 'Reach Inventory synced from Google Sheets', detail: `${result.recordsLoaded} records across ${result.cities} cities` });
      res.json(result);
    } else {
      res.status(500).json(result);
    }
  });

  // ── Commercial Proposals ──────────────────────────────────────────────────
  app.post('/api/proposals', authRequired, requirePermission('pitch:write', 'proposals:create'), async (req, res) => {
    const {
      leadId = null,
      clientName = 'Doctor',
      clinicName = 'Clinic',
      city = 'Bangalore',
      docType = 'proposal',
      termMonths = 3,
      primeConfig = {},
      reachCampaigns = [],
      discountType = 'amount',
      discountVal = 0,
      subtotal = 0,
      gstAmount = 0,
      netAmount = 0,
      senderName = req.user.name || 'Practo Representative',
      senderPhone = '+918071579481',
    } = req.body || {};

    const id = `prop_${nanoid(10)}`;
    const ts = now();

    db.prepare(`
      INSERT INTO commercial_proposals (
        id, lead_id, client_name, clinic_name, city, doc_type, term_months,
        prime_config, reach_campaigns, discount_type, discount_val, subtotal,
        gst_amount, net_amount, sender_name, sender_phone, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, leadId, clientName, clinicName, city, docType, Number(termMonths) || 3,
      JSON.stringify(primeConfig), JSON.stringify(reachCampaigns), discountType,
      Number(discountVal) || 0, Number(subtotal) || 0, Number(gstAmount) || 0,
      Number(netAmount) || 0, senderName, senderPhone, ts
    );

    recordAuditLog({
      req,
      action: 'proposal.create',
      entityType: 'commercial_proposal',
      entityId: id,
      details: `Created ${docType.toUpperCase()} for ${clinicName} (₹${netAmount})`,
    });

    logEvent({
      type: 'info',
      category: 'proposals',
      message: `Commercial Proposal generated for ${clinicName}`,
      meta: { id, clinicName, netAmount },
    });

    await persistDurableDbNow({ force: true });

    res.status(201).json({ id, ok: true, createdAt: ts });
  });

  app.get('/api/proposals', authRequired, requirePermission('pitch:read', 'proposals:read'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM commercial_proposals ORDER BY created_at DESC LIMIT 50').all();
    res.json(rows.map((r) => ({
      ...r,
      prime_config: (() => { try { return JSON.parse(r.prime_config); } catch { return {}; } })(),
      reach_campaigns: (() => { try { return JSON.parse(r.reach_campaigns); } catch { return []; } })(),
    })));
  });

  app.get('/api/proposals/:id', authRequired, requirePermission('pitch:read', 'proposals:read'), (req, res) => {
    const row = db.prepare('SELECT * FROM commercial_proposals WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Proposal not found' });
    res.json({
      ...row,
      prime_config: (() => { try { return JSON.parse(row.prime_config); } catch { return {}; } })(),
      reach_campaigns: (() => { try { return JSON.parse(row.reach_campaigns); } catch { return []; } })(),
    });
  });

  app.patch('/api/proposals/:id/status', authRequired, requirePermission('pitch:write', 'proposals:approve'), async (req, res) => {
    const existing = db.prepare('SELECT id FROM commercial_proposals WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Proposal not found' });
    const nextStatus = String(req.body?.status || 'dispatched').trim();
    db.prepare('UPDATE commercial_proposals SET status = ? WHERE id = ?').run(nextStatus, req.params.id);
    recordAuditLog({
      req,
      action: 'proposal.status_update',
      entityType: 'commercial_proposal',
      entityId: req.params.id,
      details: `Updated proposal status to ${nextStatus}`,
    });
    await persistDurableDbNow({ force: true });
    res.json({ ok: true, id: req.params.id, status: nextStatus });
  });

  // ── WhatsApp Proposal Summary Generator ───────────────────────────────────
  app.post('/api/proposals/whatsapp-summary', authRequired, requirePermission('pitch:read'), (req, res) => {
    const { clientName, clinicName, items = [], netAmount, senderName = 'Practo Team' } = req.body || {};

    const itemsText = items.map((it) => `• ${it.name}: ₹${Number(it.amount).toLocaleString('en-IN')}`).join('\n');
    const message = `*Practo Official Commercial Proposal*\n\nDear ${clientName || 'Doctor'},\n\nHere is the customized commercial proposal summary for *${clinicName || 'your clinic'}*:\n\n*Services & Campaigns Included:*\n${itemsText || '• Practo Growth Partnership'}\n\n*Final Total Investment (incl. 18% GST):* ₹${Number(netAmount || 0).toLocaleString('en-IN')}\n\nThis commercial quote is valid for 15 days from issue. Please let me know if you would like to proceed with clinic verification.\n\nBest Regards,\n*${senderName}*\nPracto Enterprise Team\n📞 +91 80715 79481`;

    const waLink = `https://wa.me/?text=${encodeURIComponent(message)}`;
    res.json({ message, waLink });
  });

  // ── Custom Proposal Studio (PDF-Grade Interactive Decks) ──────────────────
  app.get('/api/custom-proposals', authRequired, requirePermission('pitch:read', 'proposals:read'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM custom_proposals ORDER BY updated_at DESC LIMIT 60').all();
    res.json(rows.map((r) => ({
      ...r,
      payload: (() => { try { return JSON.parse(r.payload); } catch { return {}; } })(),
    })));
  });

  app.post('/api/custom-proposals', authRequired, requirePermission('pitch:write', 'proposals:create'), async (req, res) => {
    const b = req.body || {};
    const id = `cprop_${nanoid(10)}`;
    const ts = now();

    db.prepare(`
      INSERT INTO custom_proposals (
        id, title, template_key, clinic_name, doctor_name, city, speciality,
        status, offer_total, payload, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(b.title || `${b.clinicName || 'Clinic'} — Spotlight Proposal`),
      String(b.templateKey || 'spotlight_reservation'),
      String(b.clinicName || 'Clinic'),
      String(b.doctorName || ''),
      String(b.city || 'Bangalore'),
      String(b.speciality || 'Dentistry'),
      String(b.status || 'draft'),
      Number(b.offerTotal) || 0,
      JSON.stringify(b.payload || {}),
      req.user?.name || 'Practo Rep',
      ts,
      ts
    );

    recordAuditLog({
      req,
      action: 'custom_proposal.create',
      entityType: 'custom_proposal',
      entityId: id,
      details: `Created custom proposal "${b.title || b.clinicName}"`,
    });

    await persistDurableDbNow({ force: true });
    res.status(201).json({ id, ok: true, createdAt: ts, updatedAt: ts });
  });

  app.put('/api/custom-proposals/:id', authRequired, requirePermission('pitch:write', 'proposals:create'), async (req, res) => {
    const existing = db.prepare('SELECT id FROM custom_proposals WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Custom proposal not found' });

    const b = req.body || {};
    const ts = now();
    db.prepare(`
      UPDATE custom_proposals SET
        title = ?, template_key = ?, clinic_name = ?, doctor_name = ?, city = ?,
        speciality = ?, status = ?, offer_total = ?, payload = ?, updated_at = ?
      WHERE id = ?
    `).run(
      String(b.title || 'Custom Proposal'),
      String(b.templateKey || 'spotlight_reservation'),
      String(b.clinicName || 'Clinic'),
      String(b.doctorName || ''),
      String(b.city || 'Bangalore'),
      String(b.speciality || 'Dentistry'),
      String(b.status || 'draft'),
      Number(b.offerTotal) || 0,
      JSON.stringify(b.payload || {}),
      ts,
      req.params.id
    );

    await persistDurableDbNow({ force: true });
    res.json({ ok: true, id: req.params.id, updatedAt: ts });
  });

  app.delete('/api/custom-proposals/:id', authRequired, requirePermission('pitch:write', 'proposals:create'), async (req, res) => {
    const existing = db.prepare('SELECT id FROM custom_proposals WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Custom proposal not found' });
    db.prepare('DELETE FROM custom_proposals WHERE id = ?').run(req.params.id);
    await persistDurableDbNow({ force: true });
    res.json({ ok: true });
  });

  app.post('/api/custom-proposals/ai-draft', authRequired, requirePermission('pitch:write', 'leads:read'), async (req, res) => {
    const {
      clinicName = 'Premier Clinic',
      doctorName = 'Doctor',
      city = 'Bangalore',
      zone = 'HSR Layout',
      speciality = 'General Dentistry',
      position = '1st Position',
      durationMonths = 3,
      offerRateInclGst = 90720,
      goal = 'Highlight local demand, catchment advantage, break-even economics, and urgency',
    } = req.body || {};

    try {
      const prompt = `Create a JSON object (valid raw JSON only, no markdown fences) to customize a Practo Reach Spotlight PDF Partnership Proposal for:
Clinic: ${clinicName}
Doctor/Lead: ${doctorName}
City: ${city}, Zone: ${zone}
Speciality: ${speciality}
Slot: ${position} for ${durationMonths} Months (Offer ₹${Number(offerRateInclGst).toLocaleString('en-IN')} incl. GST)
Goal: ${goal}

Return JSON with exact keys:
{
  "headline": "short punchy proposal title (max 10 words)",
  "subheadline": "1-sentence executive subtitle",
  "whyMatters": "2-3 sentences tailored to this clinic, speciality, and locality demand",
  "qaEligibilityNote": "1-2 sentences explaining why this clinic qualifies for management QA slot",
  "urgencyBanner": "1 crisp urgency line referencing limited slots",
  "closingNote": "2-sentence CTA paragraph for the doctor",
  "suggestedNextSteps": ["step 1", "step 2", "step 3", "step 4"]
}`;

      const raw = await nemotronChat({
        messages: [
          { role: 'system', content: 'You are an expert Practo Enterprise Commercial Strategist. Output strictly valid JSON with no markdown.' },
          { role: 'user', content: prompt },
        ],
        maxTokens: 700,
        temperature: 0.35,
      });

      let parsed = null;
      try {
        const cleaned = String(raw || '').replace(/```json|```/gi, '').trim();
        const start = cleaned.indexOf('{');
        const end = cleaned.lastIndexOf('}');
        parsed = JSON.parse(start >= 0 && end >= start ? cleaned.slice(start, end + 1) : cleaned);
      } catch {
        parsed = {
          headline: `${zone} ${position} Spotlight Proposal for ${clinicName}`,
          subheadline: `Hyper-local ${speciality} visibility, traffic analytics, and break-even ROI plan prepared for ${clinicName}.`,
          whyMatters: String(raw || '').slice(0, 320) || `${clinicName} in ${zone}, ${city} can capture high-intent ${speciality} patients searching across neighboring catchment localities.`,
        };
      }

      res.json({ ok: true, draft: parsed, model: 'nvidia/nemotron-3-ultra-550b-a55b' });
    } catch (err) {
      res.status(500).json({ error: err.message || 'AI Proposal Draft failed' });
    }
  });
}
