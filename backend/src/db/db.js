import path from 'path';
import fs from 'fs';
import { getDataDir } from '../config.js';
import { wasmBinary } from './sqlWasmBinary.js';

const dataDir = getDataDir();
const dbPath = path.join(dataDir, 'elite-sales.db');

function normalizeArgs(params) {
  if (!params || params.length === 0) return [];
  const raw = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  return raw.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
}

class SqliteShim {
  constructor(rawDb, savePath, SQL) {
    this.rawDb = rawDb;
    this.savePath = savePath;
    this.SQL = SQL;
  }

  pragma(sql) {
    try { this.rawDb.run(`PRAGMA ${sql};`); } catch {}
  }

  exec(sql) {
    try {
      this.rawDb.run(sql);
      this._persist();
    } catch (err) {
      console.warn('[DB Exec Warning]:', err.message);
    }
  }

  prepare(sql) {
    const raw = this.rawDb;
    const self = this;
    return {
      get(...params) {
        const args = normalizeArgs(params);
        let stmt;
        try {
          stmt = raw.prepare(sql);
          if (args.length > 0) stmt.bind(args);
          let row = undefined;
          if (stmt.step()) row = stmt.getAsObject();
          return row;
        } catch (err) {
          console.error('[DB prepare.get error]', err.message, 'SQL:', sql);
          throw err;
        } finally {
          if (stmt) {
            try { stmt.free(); } catch {}
          }
        }
      },
      all(...params) {
        const args = normalizeArgs(params);
        let stmt;
        try {
          stmt = raw.prepare(sql);
          if (args.length > 0) stmt.bind(args);
          const rows = [];
          while (stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } catch (err) {
          console.error('[DB prepare.all error]', err.message, 'SQL:', sql);
          throw err;
        } finally {
          if (stmt) {
            try { stmt.free(); } catch {}
          }
        }
      },
      run(...params) {
        const args = normalizeArgs(params);
        try {
          if (args.length > 0) {
            raw.run(sql, args);
          } else {
            raw.run(sql);
          }
          self._persist();
          return {
            changes: typeof raw.getRowsModified === 'function' ? raw.getRowsModified() : 1,
            lastInsertRowid: 1,
          };
        } catch (err) {
          console.error('[DB prepare.run error]', err.message, 'SQL:', sql);
          throw err;
        }
      }
    };
  }

  transaction(fn) {
    return (...args) => {
      this.exec('BEGIN;');
      try {
        const res = fn(...args);
        this.exec('COMMIT;');
        return res;
      } catch (err) {
        try { this.exec('ROLLBACK;'); } catch {}
        throw err;
      }
    };
  }

  flush() {
    this._persist();
  }

  exportBuffer() {
    try {
      if (this.rawDb && typeof this.rawDb.export === 'function') {
        return Buffer.from(this.rawDb.export());
      }
      if (this.savePath && fs.existsSync(this.savePath)) {
        return fs.readFileSync(this.savePath);
      }
    } catch {}
    return null;
  }

  reloadFromBuffer(buffer) {
    if (!buffer || !this.SQL) return false;
    try {
      if (this.rawDb && typeof this.rawDb.close === 'function') {
        try { this.rawDb.close(); } catch {}
      }
      this.rawDb = new this.SQL.Database(buffer);
      this.pragma('foreign_keys = ON');
      ensureSchema(this);
      this._persist();
      return true;
    } catch (err) {
      console.error('[DB reloadFromBuffer error]', err.message);
      return false;
    }
  }

  reloadFromFile() {
    if (this.savePath && fs.existsSync(this.savePath)) {
      try {
        const fileBuffer = fs.readFileSync(this.savePath);
        return this.reloadFromBuffer(fileBuffer);
      } catch (err) {
        console.error('[DB reloadFromFile error]', err.message);
        return false;
      }
    }
    return false;
  }

  _persist() {
    if (this.savePath) {
      try {
        const data = this.rawDb.export();
        const buf = Buffer.from(data);
        fs.writeFileSync(this.savePath, buf);
        // Also persist to repo data directory if writable and different
        const localRepoPath = path.join(process.cwd(), 'data', 'elite-sales.db');
        if (localRepoPath !== this.savePath && fs.existsSync(path.dirname(localRepoPath))) {
          try { fs.writeFileSync(localRepoPath, buf); } catch {}
        }
      } catch (err) {
        console.error('[DB Persist Error]:', err.message);
      }
    }
  }
}

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);

let db;
if (!isServerless) {
  try {
    const betterSqlite = await import('better-sqlite3');
    const Database = betterSqlite.default || betterSqlite;
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.flush = () => { try { db.pragma('wal_checkpoint(RESTART)'); } catch {} };
    db.exportBuffer = () => { try { return fs.readFileSync(dbPath); } catch { return null; } };
    db.reloadFromFile = () => true;
    db.reloadFromBuffer = (buf) => { try { fs.writeFileSync(dbPath, buf); return true; } catch { return false; } };
  } catch (err) {
    console.warn('[DB Engine] Local native better-sqlite3 unavailable, using WebAssembly SQLite:', err.message);
  }
}

if (!db) {
  const { default: initSqlJs } = await import('sql.js');
  const SQL = await initSqlJs({ wasmBinary });

  // On serverless cold starts, copy bundled database to /tmp if dbPath does not exist yet
  if (isServerless && !fs.existsSync(dbPath)) {
    const candidatePaths = [
      path.join(process.cwd(), 'data', 'elite-sales.db'),
      path.join(dataDir, '../data', 'elite-sales.db'),
      path.join('/var/task/data', 'elite-sales.db'),
    ];
    for (const cand of candidatePaths) {
      if (fs.existsSync(cand)) {
        try {
          fs.mkdirSync(path.dirname(dbPath), { recursive: true });
          fs.copyFileSync(cand, dbPath);
          console.log(`[DB Init] Seeded /tmp database from bundled ${cand}`);
          break;
        } catch (copyErr) {
          console.warn('[DB Init] Failed to copy bundled DB:', copyErr.message);
        }
      }
    }
  }

  let rawDb;
  if (fs.existsSync(dbPath)) {
    try {
      const fileBuffer = fs.readFileSync(dbPath);
      rawDb = new SQL.Database(fileBuffer);
    } catch {
      rawDb = new SQL.Database();
    }
  } else {
    rawDb = new SQL.Database();
  }
  db = new SqliteShim(rawDb, dbPath, SQL);
  db.pragma('foreign_keys = ON');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    username TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    permissions TEXT NOT NULL DEFAULT '[]',
    active INTEGER DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS system_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    detail TEXT DEFAULT '',
    user_id TEXT,
    meta TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    company TEXT,
    title TEXT,
    tags TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    company TEXT,
    title TEXT,
    source TEXT DEFAULT 'manual',
    stage TEXT DEFAULT 'new',
    score INTEGER DEFAULT 0,
    value REAL DEFAULT 0,
    status TEXT DEFAULT 'open',
    assigned_to TEXT DEFAULT 'Unassigned',
    last_contacted_at TEXT,
    next_action TEXT,
    notes TEXT DEFAULT '',
    tags TEXT DEFAULT '[]',
    temperature TEXT DEFAULT '',
    preferred_channel TEXT DEFAULT '',
    city TEXT DEFAULT '',
    locality TEXT DEFAULT '',
    speciality TEXT DEFAULT '',
    on_practo INTEGER DEFAULT 0,
    practo_rating REAL DEFAULT 0,
    practo_reviews INTEGER DEFAULT 0,
    practo_url TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    owner_phone TEXT DEFAULT '',
    owner_email TEXT DEFAULT '',
    marketing_name TEXT DEFAULT '',
    marketing_phone TEXT DEFAULT '',
    marketing_email TEXT DEFAULT '',
    reception_phone TEXT DEFAULT '',
    product_interest TEXT DEFAULT 'prime',
    workflow_stage TEXT DEFAULT 'manual',
    website TEXT DEFAULT '',
    apollo_enriched INTEGER DEFAULT 0,
    linkedin_url TEXT DEFAULT '',
    gmb_rating REAL DEFAULT 0,
    gmb_reviews INTEGER DEFAULT 0,
    gmb_url TEXT DEFAULT '',
    clinic_name TEXT DEFAULT '',
    doctor_name TEXT DEFAULT '',
    address TEXT DEFAULT '',
    is_ad_advertiser INTEGER DEFAULT 0,
    ad_channel TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_leads_updated ON leads(updated_at);

  CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    contact_id TEXT,
    type TEXT NOT NULL,
    channel TEXT,
    title TEXT NOT NULL,
    detail TEXT DEFAULT '',
    status TEXT DEFAULT 'completed',
    created_at TEXT NOT NULL,
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL,
    FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS autopilot_campaigns (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel TEXT NOT NULL,
    status TEXT DEFAULT 'paused',
    goal TEXT DEFAULT '',
    message_template TEXT DEFAULT '',
    daily_limit INTEGER DEFAULT 50,
    sent_today INTEGER DEFAULT 0,
    success_rate REAL DEFAULT 0,
    integration_id TEXT,
    subject TEXT DEFAULT '',
    channel_config TEXT DEFAULT '{}',
    ai_personalize INTEGER DEFAULT 0,
    run_mode TEXT DEFAULT 'live',
    last_run_day TEXT,
    product_pitch TEXT DEFAULT '',
    dialogue_id TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lead_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS api_integrations (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    category TEXT NOT NULL,
    enabled INTEGER DEFAULT 0,
    status TEXT DEFAULT 'ready',
    config TEXT DEFAULT '{}',
    secrets TEXT DEFAULT '{}',
    last_tested_at TEXT,
    last_test_message TEXT DEFAULT '',
    last_test_ok INTEGER,
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL,
    channel TEXT DEFAULT '',
    is_default INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS pipeline_stages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    color TEXT DEFAULT '#1DB8A0',
    position INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS outreach_messages (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    job_id TEXT,
    channel TEXT NOT NULL,
    provider TEXT DEFAULT '',
    direction TEXT DEFAULT 'outbound',
    to_address TEXT DEFAULT '',
    from_address TEXT DEFAULT '',
    body TEXT DEFAULT '',
    status TEXT DEFAULT 'queued',
    provider_message_id TEXT DEFAULT '',
    meta TEXT DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_outreach_created ON outreach_messages(created_at);

  CREATE TABLE IF NOT EXISTS call_logs (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    job_id TEXT,
    channel TEXT DEFAULT 'calls',
    direction TEXT DEFAULT 'outbound',
    phone TEXT DEFAULT '',
    status TEXT DEFAULT 'queued',
    duration_sec INTEGER DEFAULT 0,
    recording_url TEXT DEFAULT '',
    transcript TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    provider TEXT DEFAULT '',
    meta TEXT DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_call_logs_created ON call_logs(created_at);

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    link TEXT DEFAULT '',
    is_read INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details TEXT DEFAULT '',
    ip_address TEXT DEFAULT '127.0.0.1',
    user_agent TEXT DEFAULT '',
    status TEXT DEFAULT 'success',
    compliance_tag TEXT DEFAULT 'HIPAA/DPDP',
    old_state TEXT DEFAULT '{}',
    new_state TEXT DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id);
  CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
  CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);

  CREATE TABLE IF NOT EXISTS compliance_consents (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    clinic_name TEXT NOT NULL,
    contact_person TEXT,
    channel TEXT NOT NULL,
    consent_status TEXT DEFAULT 'opted_in',
    purpose TEXT DEFAULT 'B2B Sales Communication',
    ip_address TEXT DEFAULT '127.0.0.1',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS scraped_clinics (
    id TEXT PRIMARY KEY,
    clinic_name TEXT NOT NULL,
    city TEXT NOT NULL,
    locality TEXT NOT NULL,
    speciality TEXT NOT NULL,
    address TEXT DEFAULT '',
    on_practo INTEGER DEFAULT 0,
    practo_rating REAL DEFAULT 0,
    practo_reviews INTEGER DEFAULT 0,
    practo_url TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    owner_phone TEXT DEFAULT '',
    owner_email TEXT DEFAULT '',
    marketing_name TEXT DEFAULT '',
    marketing_phone TEXT DEFAULT '',
    marketing_email TEXT DEFAULT '',
    reception_phone TEXT DEFAULT '',
    assigned_crm INTEGER DEFAULT 0,
    assigned_type TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_scraped_city_loc ON scraped_clinics(city, locality);
  CREATE INDEX IF NOT EXISTS idx_scraped_spec ON scraped_clinics(speciality);

  CREATE TABLE IF NOT EXISTS autopilot_queue (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    clinic_name TEXT NOT NULL,
    city TEXT DEFAULT '',
    locality TEXT DEFAULT '',
    speciality TEXT DEFAULT '',
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    marketing_name TEXT DEFAULT '',
    product TEXT DEFAULT 'prime',
    current_stage TEXT DEFAULT 'queued',
    call_attempt_id TEXT,
    call_status TEXT DEFAULT '',
    call_duration INTEGER DEFAULT 0,
    call_transcript TEXT DEFAULT '',
    call_recording_url TEXT DEFAULT '',
    whatsapp_status TEXT DEFAULT '',
    whatsapp_message_id TEXT DEFAULT '',
    whatsapp_text TEXT DEFAULT '',
    email_status TEXT DEFAULT 'pending_review',
    email_subject TEXT DEFAULT '',
    email_body TEXT DEFAULT '',
    approved_by TEXT DEFAULT '',
    approved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_autopilot_stage ON autopilot_queue(current_stage);
  CREATE INDEX IF NOT EXISTS idx_autopilot_lead ON autopilot_queue(lead_id);

  CREATE TABLE IF NOT EXISTS commercial_proposals (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    client_name TEXT NOT NULL,
    clinic_name TEXT NOT NULL,
    city TEXT NOT NULL,
    doc_type TEXT DEFAULT 'proposal',
    term_months INTEGER DEFAULT 3,
    prime_config TEXT DEFAULT '{}',
    reach_campaigns TEXT DEFAULT '[]',
    discount_type TEXT DEFAULT 'amount',
    discount_val REAL DEFAULT 0,
    subtotal REAL DEFAULT 0,
    gst_amount REAL DEFAULT 0,
    net_amount REAL DEFAULT 0,
    sender_name TEXT DEFAULT 'Karan Patel',
    sender_phone TEXT DEFAULT '+918071579481',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_proposals_created ON commercial_proposals(created_at);

  CREATE TABLE IF NOT EXISTS custom_proposals (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    template_key TEXT DEFAULT 'spotlight_reservation',
    clinic_name TEXT NOT NULL,
    doctor_name TEXT DEFAULT '',
    city TEXT DEFAULT 'Bangalore',
    speciality TEXT DEFAULT 'Dentistry',
    status TEXT DEFAULT 'draft',
    offer_total REAL DEFAULT 0,
    payload TEXT DEFAULT '{}',
    created_by TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_custom_proposals_updated ON custom_proposals(updated_at);
`);

// username index (safe for existing DBs)
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)
  WHERE username IS NOT NULL AND username != ''
`);

function ensureColumn(table, column, def) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
    }
  } catch { /* ignore */ }
}

ensureColumn('leads', 'tags', "TEXT DEFAULT '[]'");
ensureColumn('leads', 'temperature', "TEXT DEFAULT ''");
ensureColumn('leads', 'preferred_channel', "TEXT DEFAULT ''");
ensureColumn('leads', 'next_action', "TEXT DEFAULT ''");
ensureColumn('leads', 'city', "TEXT DEFAULT ''");
ensureColumn('leads', 'locality', "TEXT DEFAULT ''");
ensureColumn('leads', 'speciality', "TEXT DEFAULT ''");
ensureColumn('leads', 'on_practo', "INTEGER DEFAULT 0");
ensureColumn('leads', 'practo_rating', "REAL DEFAULT 0");
ensureColumn('leads', 'practo_reviews', "INTEGER DEFAULT 0");
ensureColumn('leads', 'practo_url', "TEXT DEFAULT ''");
ensureColumn('leads', 'owner_name', "TEXT DEFAULT ''");
ensureColumn('leads', 'owner_phone', "TEXT DEFAULT ''");
ensureColumn('leads', 'owner_email', "TEXT DEFAULT ''");
ensureColumn('leads', 'marketing_name', "TEXT DEFAULT ''");
ensureColumn('leads', 'marketing_phone', "TEXT DEFAULT ''");
ensureColumn('leads', 'marketing_email', "TEXT DEFAULT ''");
ensureColumn('leads', 'reception_phone', "TEXT DEFAULT ''");
ensureColumn('leads', 'product_interest', "TEXT DEFAULT 'prime'");
ensureColumn('leads', 'workflow_stage', "TEXT DEFAULT 'manual'");

// Scraped Clinics SEO Ads, Apollo & GMB enrichment columns
ensureColumn('scraped_clinics', 'is_ad_advertiser', 'INTEGER DEFAULT 0');
ensureColumn('scraped_clinics', 'ad_channel', "TEXT DEFAULT ''");
ensureColumn('scraped_clinics', 'gmb_rating', 'REAL DEFAULT 0');
ensureColumn('scraped_clinics', 'gmb_reviews', 'INTEGER DEFAULT 0');
ensureColumn('scraped_clinics', 'gmb_url', "TEXT DEFAULT ''");
ensureColumn('scraped_clinics', 'website', "TEXT DEFAULT ''");
ensureColumn('scraped_clinics', 'apollo_enriched', 'INTEGER DEFAULT 0');
ensureColumn('scraped_clinics', 'linkedin_url', "TEXT DEFAULT ''");
ensureColumn('scraped_clinics', 'consultation_fee', 'INTEGER DEFAULT 0');
ensureColumn('scraped_clinics', 'experience_years', 'INTEGER DEFAULT 0');

ensureColumn('leads', 'website', "TEXT DEFAULT ''");
ensureColumn('leads', 'apollo_enriched', 'INTEGER DEFAULT 0');
ensureColumn('leads', 'linkedin_url', "TEXT DEFAULT ''");
ensureColumn('leads', 'gmb_rating', 'REAL DEFAULT 0');
ensureColumn('leads', 'gmb_reviews', 'INTEGER DEFAULT 0');
ensureColumn('leads', 'gmb_url', "TEXT DEFAULT ''");
ensureColumn('leads', 'clinic_name', "TEXT DEFAULT ''");
ensureColumn('leads', 'doctor_name', "TEXT DEFAULT ''");
ensureColumn('leads', 'address', "TEXT DEFAULT ''");
ensureColumn('leads', 'is_ad_advertiser', 'INTEGER DEFAULT 0');
ensureColumn('leads', 'ad_channel', "TEXT DEFAULT ''");

// User-level & SuperAdmin extra settings columns
ensureColumn('users', 'territory', "TEXT DEFAULT '[\"Bangalore\"]'");
ensureColumn('users', 'monthly_quota', "INTEGER DEFAULT 50");
ensureColumn('users', 'daily_call_limit', "INTEGER DEFAULT 100");
ensureColumn('users', 'can_export', "INTEGER DEFAULT 1");
ensureColumn('users', 'can_trigger_autopilot', "INTEGER DEFAULT 1");
ensureColumn('users', 'can_approve_proposals', "INTEGER DEFAULT 0");
ensureColumn('users', 'status', "TEXT DEFAULT 'active'");
ensureColumn('users', 'phone', "TEXT DEFAULT ''");
ensureColumn('users', 'department', "TEXT DEFAULT 'Enterprise Sales'");

// Autopilot human interference & retry columns
ensureColumn('autopilot_queue', 'human_interference_required', "INTEGER DEFAULT 0");
ensureColumn('autopilot_queue', 'human_reason', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'retry_count', "INTEGER DEFAULT 0");
ensureColumn('autopilot_queue', 'next_retry_at', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'call_disposition', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'doctor_sentiment', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'interest_score', "INTEGER DEFAULT 0");
ensureColumn('autopilot_queue', 'doctor_intent', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'objections_detected', "TEXT DEFAULT '[]'");
ensureColumn('autopilot_queue', 'proposal_id', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'proposal_amount', "REAL DEFAULT 0");
ensureColumn('autopilot_queue', 'auto_pilot_mode', "TEXT DEFAULT 'full_auto'");
ensureColumn('autopilot_queue', 'reach_slot_id', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'reach_slot_position', "TEXT DEFAULT ''");
ensureColumn('autopilot_queue', 'reach_slot_price', "REAL DEFAULT 0");
ensureColumn('autopilot_queue', 'reach_monthly_searches', "INTEGER DEFAULT 0");
ensureColumn('autopilot_queue', 'reach_slot_details', "TEXT DEFAULT '{}'");

// Voice Agent, Telephony & Dual Sentiment Analysis columns
ensureColumn('call_logs', 'voice_engine', "TEXT DEFAULT 'sarvam'");
ensureColumn('call_logs', 'telephony_provider', "TEXT DEFAULT 'sarvam'");
ensureColumn('call_logs', 'agent_type', "TEXT DEFAULT 'ai'");
ensureColumn('call_logs', 'transcription_json', "TEXT DEFAULT '[]'");
ensureColumn('call_logs', 'doctor_sentiment', "TEXT DEFAULT 'neutral'");
ensureColumn('call_logs', 'agent_sentiment', "TEXT DEFAULT 'professional'");
ensureColumn('call_logs', 'sentiment_score', "REAL DEFAULT 0");
ensureColumn('call_logs', 'interest_score', "INTEGER DEFAULT 0");
ensureColumn('call_logs', 'objections_detected', "TEXT DEFAULT '[]'");
ensureColumn('call_logs', 'talk_listen_ratio', "TEXT DEFAULT '50:50'");
ensureColumn('call_logs', 'interruption_count', "INTEGER DEFAULT 0");
ensureColumn('call_logs', 'qa_coaching_notes', "TEXT DEFAULT ''");
ensureColumn('call_logs', 'doctor_intent', "TEXT DEFAULT ''");
ensureColumn('call_logs', 'audio_url', "TEXT DEFAULT ''");
ensureColumn('commercial_proposals', 'status', "TEXT DEFAULT 'pending_approval'");

function ensureSchema(targetDb = db) {
  const addCol = (table, column, def) => {
    try {
      const cols = targetDb.prepare(`PRAGMA table_info(${table})`).all();
      if (!cols.some((c) => c.name === column)) {
        targetDb.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
      }
    } catch { /* ignore */ }
  };

  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS user_google_sheets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_user_id TEXT DEFAULT '',
      owner_name TEXT DEFAULT 'Unassigned',
      order_id TEXT DEFAULT '',
      sheet_url TEXT NOT NULL,
      category_default TEXT DEFAULT 'General',
      auto_sync INTEGER DEFAULT 1,
      column_map TEXT DEFAULT '{}',
      last_synced_at TEXT DEFAULT '',
      row_count INTEGER DEFAULT 0,
      last_error TEXT DEFAULT '',
      cached_rows TEXT DEFAULT '[]',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_sheets_owner ON user_google_sheets(owner_user_id, owner_name);

    CREATE TABLE IF NOT EXISTS user_reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT DEFAULT '',
      user_name TEXT DEFAULT 'Unassigned',
      lead_id TEXT DEFAULT '',
      order_id TEXT DEFAULT '',
      title TEXT NOT NULL,
      message TEXT DEFAULT '',
      category TEXT DEFAULT 'Follow-Up',
      pipeline_stage TEXT DEFAULT '',
      product_line TEXT DEFAULT '',
      due_at TEXT NOT NULL,
      channels TEXT DEFAULT '["in_app"]',
      status TEXT DEFAULT 'pending',
      sent_channels TEXT DEFAULT '[]',
      last_sent_at TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reminders_due ON user_reminders(status, due_at);
    CREATE INDEX IF NOT EXISTS idx_reminders_user ON user_reminders(user_id, user_name);

    CREATE TABLE IF NOT EXISTS dev_fixer_runs (
      id TEXT PRIMARY KEY,
      actor_id TEXT DEFAULT '',
      actor_name TEXT DEFAULT 'SuperAdmin',
      kind TEXT DEFAULT 'bug_fix',
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      status TEXT DEFAULT 'analyzed',
      target_files TEXT DEFAULT '[]',
      analysis TEXT DEFAULT '',
      patch_preview TEXT DEFAULT '',
      test_results TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dev_fixer_created ON dev_fixer_runs(created_at);

    CREATE TABLE IF NOT EXISTS custom_proposals (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      template_key TEXT DEFAULT 'spotlight_reservation',
      clinic_name TEXT NOT NULL,
      doctor_name TEXT DEFAULT '',
      city TEXT DEFAULT 'Bangalore',
      speciality TEXT DEFAULT 'Dentistry',
      status TEXT DEFAULT 'draft',
      offer_total REAL DEFAULT 0,
      payload TEXT DEFAULT '{}',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_custom_proposals_updated ON custom_proposals(updated_at);

    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      fab_id TEXT DEFAULT '',
      lead_id TEXT DEFAULT '',
      clinic_name TEXT NOT NULL,
      doctor_name TEXT DEFAULT '',
      product TEXT DEFAULT 'Reach Spotlight',
      slot_position TEXT DEFAULT '1',
      city TEXT DEFAULT '',
      zone TEXT DEFAULT '',
      locality TEXT DEFAULT '',
      keyword TEXT DEFAULT '',
      mrr REAL DEFAULT 0,
      stage TEXT DEFAULT 'Demo Completed',
      interest_score INTEGER DEFAULT 10,
      video_shoot_by TEXT DEFAULT 'Doctor',
      pipeline TEXT DEFAULT 'No',
      proposal_id TEXT DEFAULT '',
      order_status TEXT DEFAULT '',
      ufr_status TEXT DEFAULT 'Non-UFR',
      source TEXT DEFAULT 'manual',
      owner_user_id TEXT DEFAULT '',
      owner_name TEXT DEFAULT '',
      sop_checked_at TEXT DEFAULT '',
      sop_blocked_reason TEXT DEFAULT '',
      comments TEXT DEFAULT '',
      next_follow_up_at TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_opp_fab ON opportunities(fab_id);
    CREATE INDEX IF NOT EXISTS idx_opp_stage ON opportunities(stage);
    CREATE INDEX IF NOT EXISTS idx_opp_city_zone ON opportunities(city, zone);
    CREATE INDEX IF NOT EXISTS idx_opp_owner ON opportunities(owner_name);

    CREATE TABLE IF NOT EXISTS slot_blocks (
      id TEXT PRIMARY KEY,
      slot_key TEXT NOT NULL,
      city TEXT NOT NULL,
      zone TEXT NOT NULL,
      keyword TEXT NOT NULL,
      position TEXT DEFAULT '1',
      case_type TEXT DEFAULT 'Hunting',
      payment_received INTEGER DEFAULT 0,
      payment_link TEXT DEFAULT '',
      clinic_name TEXT NOT NULL,
      fab_id TEXT DEFAULT '',
      mrr REAL DEFAULT 0,
      blocked_by TEXT DEFAULT '',
      spoc TEXT DEFAULT '',
      approval_status TEXT DEFAULT 'approved',
      approved_by TEXT DEFAULT '',
      tat_hours INTEGER DEFAULT 72,
      rule_applied TEXT DEFAULT '',
      acm_transfer_required INTEGER DEFAULT 0,
      blocked_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      cooling_ends_at TEXT DEFAULT '',
      status TEXT DEFAULT 'blocked',
      notes TEXT DEFAULT '',
      audit_trail TEXT DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_slot_blocks_key ON slot_blocks(slot_key, status);
    CREATE INDEX IF NOT EXISTS idx_slot_blocks_expiry ON slot_blocks(status, expires_at);

    CREATE TABLE IF NOT EXISTS muse_memory (
      id TEXT PRIMARY KEY,
      mem_key TEXT NOT NULL UNIQUE,
      category TEXT DEFAULT 'preference',
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS muse_runs (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      status TEXT DEFAULT 'running',
      sheet_url TEXT DEFAULT '',
      total_rows INTEGER DEFAULT 0,
      processed_rows INTEGER DEFAULT 0,
      created_opps INTEGER DEFAULT 0,
      logged_calls INTEGER DEFAULT 0,
      skipped_sop INTEGER DEFAULT 0,
      skipped_mismatch INTEGER DEFAULT 0,
      errors_count INTEGER DEFAULT 0,
      checkpoint_index INTEGER DEFAULT 0,
      stop_requested INTEGER DEFAULT 0,
      report_json TEXT DEFAULT '{}',
      actor_name TEXT DEFAULT '',
      started_at TEXT NOT NULL,
      finished_at TEXT DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_muse_runs_started ON muse_runs(started_at);

    CREATE TABLE IF NOT EXISTS muse_vm_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      mode TEXT DEFAULT 'cdp',
      cdp_url TEXT DEFAULT 'http://127.0.0.1:9222',
      target_url TEXT DEFAULT 'https://salesmaster.live',
      expected_account TEXT DEFAULT 'Madan Kumar M',
      status TEXT DEFAULT 'queued',
      current_step TEXT DEFAULT '',
      step_log TEXT DEFAULT '[]',
      requires_approval INTEGER DEFAULT 0,
      approval_prompt TEXT DEFAULT '',
      approved INTEGER DEFAULT 0,
      stop_requested INTEGER DEFAULT 0,
      last_screenshot_b64 TEXT DEFAULT '',
      verified_account TEXT DEFAULT '',
      actor_name TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_muse_vm_tasks_status ON muse_vm_tasks(status, created_at);

    CREATE TABLE IF NOT EXISTS exclusion_list (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      value TEXT NOT NULL,
      reason TEXT DEFAULT '',
      added_by TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_excl_kind_val ON exclusion_list(kind, value);

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      channels TEXT DEFAULT '["whatsapp"]',
      segment TEXT DEFAULT '',
      status TEXT DEFAULT 'draft',
      ab_variants TEXT DEFAULT '[]',
      template_body TEXT DEFAULT '',
      schedule_at TEXT DEFAULT '',
      sent_count INTEGER DEFAULT 0,
      delivered_count INTEGER DEFAULT 0,
      read_count INTEGER DEFAULT 0,
      reply_count INTEGER DEFAULT 0,
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Structured Call Log extensions (backward compatible with existing call_logs)
  addCol('call_logs', 'fab_id', "TEXT DEFAULT ''");
  addCol('call_logs', 'opportunity_id', "TEXT DEFAULT ''");
  addCol('call_logs', 'clinic_name', "TEXT DEFAULT ''");
  addCol('call_logs', 'doctor_name', "TEXT DEFAULT ''");
  addCol('call_logs', 'product', "TEXT DEFAULT 'Reach Spotlight'");
  addCol('call_logs', 'call_type', "TEXT DEFAULT 'Log a Call'");
  addCol('call_logs', 'disposition', "TEXT DEFAULT ''");
  addCol('call_logs', 'agenda', "TEXT DEFAULT 'Demo'");
  addCol('call_logs', 'stage', "TEXT DEFAULT ''");
  addCol('call_logs', 'mrr', 'REAL DEFAULT 0');
  addCol('call_logs', 'pipeline', "TEXT DEFAULT 'No'");
  addCol('call_logs', 'comments', "TEXT DEFAULT ''");
  addCol('call_logs', 'next_follow_up_at', "TEXT DEFAULT ''");
  addCol('call_logs', 'created_by', "TEXT DEFAULT ''");

  addCol('leads', 'category', "TEXT DEFAULT 'General'");
  addCol('leads', 'product_line', "TEXT DEFAULT ''");
  addCol('leads', 'follow_up_at', "TEXT DEFAULT ''");
  addCol('leads', 'order_id', "TEXT DEFAULT ''");
  addCol('leads', 'sheet_id', "TEXT DEFAULT ''");
  addCol('users', 'slack_user_id', "TEXT DEFAULT ''");
  addCol('users', 'whatsapp_number', "TEXT DEFAULT ''");
  addCol('users', 'gmail_email', "TEXT DEFAULT ''");
  addCol('users', 'user_settings', "TEXT DEFAULT '{}'");

  // Ensure Google Calendar connector exists alongside Slack, Gmail, Sheets, Sarvam, WhatsApp, etc.
  try {
    const ts = new Date().toISOString();
    targetDb.prepare(
      `INSERT OR IGNORE INTO api_integrations
       (id, provider, label, category, enabled, status, config, secrets, notes, updated_at, channel, is_default)
       VALUES (?, ?, ?, ?, 0, 'ready', ?, '{}', ?, ?, ?, 0)`
    ).run(
      'int_google_calendar',
      'google_calendar',
      'Google Calendar',
      'Scheduling & Alerts',
      JSON.stringify({ calendarId: 'primary', timezone: 'Asia/Kolkata', defaultDurationMin: 30, createMeetLink: true }),
      'Follow-up demos, slot-opening reminders, and Google Calendar event links / .ics sync',
      ts,
      'calendar'
    );
  } catch { /* ignore if columns differ */ }
}

ensureSchema(db);

export default db;
