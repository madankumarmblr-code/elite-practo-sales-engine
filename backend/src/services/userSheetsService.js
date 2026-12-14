import { nanoid } from 'nanoid';
import db from '../db/db.js';
import { persistDurableDbNow } from './dbSnapshot.js';
import { logEvent } from './logger.js';

const now = () => new Date().toISOString();

export function normalizeGoogleSheetCsvUrl(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw) return '';
  if (raw.includes('/export?') || raw.includes('output=csv')) return raw;

  // Convert standard Google Sheets URL: https://docs.google.com/spreadsheets/d/<ID>/edit#gid=123
  const docMatch = raw.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (docMatch) {
    const gidMatch = raw.match(/[?#&]gid=(\d+)/);
    const gid = gidMatch ? gidMatch[1] : '0';
    return `https://docs.google.com/spreadsheets/d/${docMatch[1]}/export?format=csv&gid=${gid}`;
  }
  return raw;
}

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

export function parseCsvMatrix(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

const DEFAULT_ALIASES = {
  name: ['name', 'doctor', 'doctor_name', 'clinic', 'clinic_name', 'practice', 'practice_name', 'client', 'lead_name'],
  company: ['company', 'clinic', 'clinic_name', 'practice_name', 'hospital', 'organization'],
  order_id: ['order_id', 'order', 'order_no', 'invoice_id', 'campaign_id', 'deal_id'],
  assigned_to: ['user', 'owner', 'assigned_to', 'rep', 'sales_rep', 'agent', 'bd', 'account_owner'],
  pipeline: ['pipeline', 'stage', 'pipeline_stage', 'funnel', 'deal_stage', 'status'],
  follows: ['follows', 'follow_up', 'followup', 'follow_ups', 'next_follow_up', 'next_action', 'follow_up_notes', 'remark', 'remarks'],
  follow_up_at: ['follow_up_at', 'follow_up_date', 'followup_date', 'due_date', 'reminder_date', 'next_call_date'],
  lines: ['lines', 'line', 'product_line', 'product', 'product_interest', 'vertical', 'offering'],
  category: ['category', 'lead_category', 'segment', 'tier', 'bucket', 'type'],
  phone: ['phone', 'mobile', 'contact', 'phone_number', 'whatsapp', 'owner_phone'],
  email: ['email', 'mail', 'gmail', 'owner_email'],
  city: ['city', 'reach_city', 'location'],
  locality: ['locality', 'zone', 'area', 'micromarket'],
  speciality: ['speciality', 'specialty', 'keyword', 'department'],
  value: ['value', 'deal_value', 'amount', 'mrr', 'price'],
  notes: ['notes', 'comment', 'comments', 'summary'],
};

function pickField(rowObj, explicitKey, aliasList) {
  const entries = Object.entries(rowObj);
  if (explicitKey) {
    const exact = entries.find(([k]) => k.toLowerCase().trim() === explicitKey.toLowerCase().trim());
    if (exact && exact[1] !== '') return String(exact[1]).trim();
  }
  for (const alias of aliasList) {
    const match = entries.find(([k]) => k.toLowerCase().replace(/[^a-z0-9]+/g, '_') === alias);
    if (match && match[1] !== '') return String(match[1]).trim();
  }
  return '';
}

function normalizePipelineStage(rawStage) {
  const s = String(rawStage || '').toLowerCase().trim();
  if (!s) return 'new';
  if (s.includes('won') || s.includes('live') || s.includes('closed')) return 'won';
  if (s.includes('lost') || s.includes('drop') || s.includes('reject')) return 'lost';
  if (s.includes('prop') || s.includes('quote')) return 'proposal';
  if (s.includes('qual') || s.includes('hot')) return 'qualified';
  if (s.includes('contact') || s.includes('call') || s.includes('follow')) return 'contacted';
  return 'new';
}

export async function testGoogleSheetCsvUrl(rawUrl) {
  const csvUrl = normalizeGoogleSheetCsvUrl(rawUrl);
  if (!csvUrl) throw new Error('Google Sheet URL is required');
  const res = await fetch(csvUrl, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Google Sheet fetch failed (${res.status})`);
  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE html') || text.trim().startsWith('<html')) {
    throw new Error('Sheet returned an HTML login page. Make sure sharing is set to "Anyone with the link can view" or publish as CSV.');
  }
  const parsed = parseCsvMatrix(text);
  return {
    ok: true,
    csvUrl,
    headers: parsed.headers,
    rowCount: parsed.rows.length,
    sample: parsed.rows.slice(0, 3),
  };
}

export async function syncUserSheet(sheetId, { upsertLeads = true } = {}) {
  const sheet = db.prepare('SELECT * FROM user_google_sheets WHERE id = ?').get(sheetId);
  if (!sheet) throw new Error('Registered Google Sheet not found');

  const columnMap = (() => { try { return JSON.parse(sheet.column_map || '{}'); } catch { return {}; } })();
  const ts = now();

  try {
    const fetched = await testGoogleSheetCsvUrl(sheet.sheet_url);
    const csvRes = await fetch(fetched.csvUrl, { signal: AbortSignal.timeout(15000) });
    const csvText = await csvRes.text();
    const { headers, rows } = parseCsvMatrix(csvText);

    const normalizedRows = rows.map((raw, idx) => {
      const name = pickField(raw, columnMap.name, DEFAULT_ALIASES.name) || `Row ${idx + 1}`;
      const company = pickField(raw, columnMap.company, DEFAULT_ALIASES.company) || name;
      const orderId = pickField(raw, columnMap.order_id, DEFAULT_ALIASES.order_id) || sheet.order_id || '';
      const owner = pickField(raw, columnMap.assigned_to, DEFAULT_ALIASES.assigned_to) || sheet.owner_name || 'Unassigned';
      const pipelineRaw = pickField(raw, columnMap.pipeline, DEFAULT_ALIASES.pipeline) || 'new';
      const follows = pickField(raw, columnMap.follows, DEFAULT_ALIASES.follows) || '';
      const followUpAt = pickField(raw, columnMap.follow_up_at, DEFAULT_ALIASES.follow_up_at) || '';
      const lines = pickField(raw, columnMap.lines, DEFAULT_ALIASES.lines) || '';
      const category = pickField(raw, columnMap.category, DEFAULT_ALIASES.category) || sheet.category_default || 'General';
      const phone = pickField(raw, columnMap.phone, DEFAULT_ALIASES.phone) || '';
      const email = pickField(raw, columnMap.email, DEFAULT_ALIASES.email) || '';
      const city = pickField(raw, columnMap.city, DEFAULT_ALIASES.city) || 'Bangalore';
      const locality = pickField(raw, columnMap.locality, DEFAULT_ALIASES.locality) || '';
      const speciality = pickField(raw, columnMap.speciality, DEFAULT_ALIASES.speciality) || 'General Physician';
      const value = Number(String(pickField(raw, columnMap.value, DEFAULT_ALIASES.value) || '0').replace(/[,₹\s]/g, '')) || 0;
      const notes = pickField(raw, columnMap.notes, DEFAULT_ALIASES.notes) || '';

      return {
        rowIndex: idx + 1,
        sheetId: sheet.id,
        sheetName: sheet.name,
        name,
        company,
        orderId,
        owner,
        pipeline: pipelineRaw,
        normalizedStage: normalizePipelineStage(pipelineRaw),
        follows,
        followUpAt,
        lines,
        category,
        phone,
        email,
        city,
        locality,
        speciality,
        value,
        notes,
        raw,
      };
    });

    let leadsUpserted = 0;
    if (upsertLeads && normalizedRows.length > 0) {
      const findByPhone = db.prepare('SELECT id FROM leads WHERE phone = ? AND phone != "" LIMIT 1');
      const findByNameSheet = db.prepare('SELECT id FROM leads WHERE lower(name) = ? AND sheet_id = ? LIMIT 1');

      const updateLead = db.prepare(`
        UPDATE leads SET
          company=?, assigned_to=?, stage=?, next_action=?, follow_up_at=?,
          product_line=?, category=?, order_id=?, city=?, locality=?,
          speciality=?, value=CASE WHEN ? > 0 THEN ? ELSE value END,
          notes=CASE WHEN ? != '' THEN ? ELSE notes END,
          sheet_id=?, updated_at=?
        WHERE id=?
      `);

      const insertLead = db.prepare(`
        INSERT INTO leads (
          id, name, email, phone, company, title, source, stage, score, value,
          status, assigned_to, notes, tags, temperature, preferred_channel,
          city, locality, speciality, product_interest, workflow_stage,
          clinic_name, doctor_name, next_action, category, product_line,
          follow_up_at, order_id, sheet_id, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, 'google_sheet', ?, 70, ?,
          'open', ?, ?, '[]', '', '',
          ?, ?, ?, ?, 'manual',
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?
        )
      `);

      const tx = db.transaction(() => {
        for (const r of normalizedRows) {
          const existing =
            (r.phone ? findByPhone.get(r.phone) : null) ||
            findByNameSheet.get(r.name.toLowerCase(), sheet.id);
          const productInterest = r.lines.toLowerCase().includes('reach') ? 'reach' : 'prime';

          if (existing) {
            updateLead.run(
              r.company, r.owner, r.normalizedStage, r.follows, r.followUpAt,
              r.lines, r.category, r.orderId, r.city, r.locality,
              r.speciality, r.value, r.value, r.notes, r.notes,
              sheet.id, ts, existing.id
            );
          } else {
            insertLead.run(
              nanoid(), r.name, r.email, r.phone, r.company, r.speciality,
              r.normalizedStage, r.value, r.owner, r.notes,
              r.city, r.locality, r.speciality, productInterest,
              r.company, r.name, r.follows, r.category, r.lines,
              r.followUpAt, r.orderId, sheet.id, ts, ts
            );
          }
          leadsUpserted++;
        }
      });
      tx();
    }

    db.prepare(`
      UPDATE user_google_sheets
      SET last_synced_at=?, row_count=?, last_error='', cached_rows=?, updated_at=?
      WHERE id=?
    `).run(ts, normalizedRows.length, JSON.stringify(normalizedRows.slice(0, 500)), ts, sheet.id);

    logEvent({
      type: 'info',
      category: 'sheets',
      message: `Synced Google Sheet "${sheet.name}" (${normalizedRows.length} rows, ${leadsUpserted} CRM leads)`,
    });
    await persistDurableDbNow({ force: true });

    return {
      ok: true,
      sheetId: sheet.id,
      headers,
      rowCount: normalizedRows.length,
      leadsUpserted,
      syncedAt: ts,
      rows: normalizedRows,
    };
  } catch (err) {
    db.prepare('UPDATE user_google_sheets SET last_error=?, updated_at=? WHERE id=?').run(err.message, ts, sheet.id);
    throw err;
  }
}

export function getSheetsOverview({ groupBy = 'user', userFilter = '', categoryFilter = '', pipelineFilter = '', search = '' } = {}) {
  const sheets = db.prepare('SELECT * FROM user_google_sheets ORDER BY lower(owner_name) ASC, lower(order_id) ASC, lower(name) ASC').all();

  const allRows = [];
  for (const s of sheets) {
    let parsed = [];
    try { parsed = JSON.parse(s.cached_rows || '[]'); } catch { parsed = []; }
    for (const r of parsed) {
      allRows.push({
        ...r,
        sheetId: s.id,
        sheetName: s.name,
        owner: r.owner || s.owner_name || 'Unassigned',
        orderId: r.orderId || s.order_id || '',
        category: r.category || s.category_default || 'General',
      });
    }
  }

  let filtered = allRows;
  if (userFilter && userFilter !== 'all') {
    const uq = userFilter.toLowerCase();
    filtered = filtered.filter((r) => String(r.owner || '').toLowerCase() === uq);
  }
  if (categoryFilter && categoryFilter !== 'all') {
    const cq = categoryFilter.toLowerCase();
    filtered = filtered.filter((r) => String(r.category || '').toLowerCase() === cq);
  }
  if (pipelineFilter && pipelineFilter !== 'all') {
    const pq = pipelineFilter.toLowerCase();
    filtered = filtered.filter((r) => String(r.pipeline || '').toLowerCase().includes(pq) || r.normalizedStage === pq);
  }
  if (search) {
    const sq = search.toLowerCase();
    filtered = filtered.filter((r) =>
      String(r.name || '').toLowerCase().includes(sq) ||
      String(r.company || '').toLowerCase().includes(sq) ||
      String(r.orderId || '').toLowerCase().includes(sq) ||
      String(r.owner || '').toLowerCase().includes(sq) ||
      String(r.follows || '').toLowerCase().includes(sq) ||
      String(r.lines || '').toLowerCase().includes(sq) ||
      String(r.category || '').toLowerCase().includes(sq)
    );
  }

  // Sort cleanly by requested order
  const keyPicker = (r) => {
    if (groupBy === 'order') return r.orderId || 'No Order ID';
    if (groupBy === 'name') return r.name || 'Unnamed';
    return r.owner || 'Unassigned';
  };

  filtered.sort((a, b) => {
    const cmp = String(keyPicker(a)).localeCompare(String(keyPicker(b)));
    if (cmp !== 0) return cmp;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  const groupsMap = new Map();
  for (const r of filtered) {
    const gKey = keyPicker(r);
    if (!groupsMap.has(gKey)) groupsMap.set(gKey, []);
    groupsMap.get(gKey).push(r);
  }

  const groups = Array.from(groupsMap.entries()).map(([key, items]) => ({
    key,
    count: items.length,
    items,
  }));

  const facets = {
    users: Array.from(new Set(allRows.map((r) => r.owner).filter(Boolean))).sort(),
    categories: Array.from(new Set(allRows.map((r) => r.category).filter(Boolean))).sort(),
    pipelines: Array.from(new Set(allRows.map((r) => r.pipeline).filter(Boolean))).sort(),
    lines: Array.from(new Set(allRows.map((r) => r.lines).filter(Boolean))).sort(),
  };

  return {
    sheets: sheets.map(({ cached_rows, ...meta }) => ({
      ...meta,
      column_map: (() => { try { return JSON.parse(meta.column_map || '{}'); } catch { return {}; } })(),
    })),
    totalRows: filtered.length,
    groupBy,
    groups,
    rows: filtered,
    facets,
  };
}
