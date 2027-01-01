import crypto from 'crypto';
import db from '../db/db.js';
import { logEvent } from './logger.js';

const SECRET_KEYS = new Set([
  'redash_api_key',
  'redash_4328_api_key',
  'redash_27314_api_key',
  'redash_27313_api_key',
  'amoga_session_cookie',
  'amoga_api_token',
  'google_sheets_api_key',
  'google_service_account_json',
  'crm_vault_password',
  'crm_vault_totp_secret',
  'instagram_access_token',
  'whatsapp_access_token',
  'gmail_app_password',
  'sarvam_api_key',
  'openai_api_key',
  'nemotron_api_key',
  'gemini_api_key',
]);

export const DEFAULT_BANTU_SETTINGS = {
  // Data Sources (keys strictly empty by default — never hard-coded!)
  redash_base_url: process.env.REDASH_BASE_URL || 'https://redash.practo.com',
  redash_query_inventory_id: process.env.REDASH_QUERY_INVENTORY_ID || '4328',
  redash_query_keywords_id: process.env.REDASH_QUERY_KEYWORDS_ID || '27314',
  redash_query_czl_id: process.env.REDASH_QUERY_CZL_ID || '27313',
  redash_api_key: '',
  redash_4328_api_key: '',
  redash_27314_api_key: '',
  redash_27313_api_key: '',

  slot_blocking_sheet_url:
    process.env.SLOT_BLOCKING_SHEET_URL ||
    'https://docs.google.com/spreadsheets/d/1TdAElTuh30KIHdOwVSO5M9G1D8coH3OKRkx-BSXl5dY/edit?usp=sharing',
  toolkit_sheet_id:
    process.env.REACH_TOOLKIT_SHEET_ID || '1u00NPu2fte0gXeipSSm1e1cnE5R_wrpJVGjeZHRz81s',
  automation_sheet_url: process.env.AUTOMATION_SHEET_URL || '',
  google_sheets_api_key: '',

  amoga_dashboard_hunting_url:
    process.env.AMOGA_DASHBOARD_HUNTING_URL ||
    'https://analytics.amoga.io/superset/dashboard/p/2lYy9b2BLwk/',
  amoga_dashboard_outcomes_url:
    process.env.AMOGA_DASHBOARD_OUTCOMES_URL ||
    'https://analytics.amoga.io/superset/dashboard/practo-prime-reach-hunting-activity-demo-outcomes',
  amoga_session_cookie: '',
  amoga_api_token: '',

  // CRM Vault metadata (passwords/secrets encrypted via AES-256-GCM)
  crm_base_url: process.env.CRM_URL || 'https://salesmaster.live',
  crm_vault_username: process.env.CRM_USERNAME || '',
  crm_vault_expected_account: process.env.CRM_EXPECTED_ACCOUNT || 'Madan Kumar M',
  crm_vault_password: '',
  crm_vault_totp_secret: '',

  // Rules & SOPs (exact rules from Reach Slot Update_Blocking + user SOP)
  sop_days: 15,
  cooling_days: 5,
  ufr_default_tat_hours: 72,
  special_block_tat_hours: 120,
  prime_ufr_min_mrr: 3500,
  special_approver_name: 'Madhusudan',
  payment_block_cutoff_day: 5, // 5th of M+1
  ufr_block_hunting_m0_m1: true,

  // Opportunity Defaults
  opp_default_product: 'Reach Spotlight',
  opp_default_source: 'Reach Hunting',
  opp_default_stage: 'Demo Completed',
  opp_default_interest: 10,
  opp_default_video_by: 'Doctor',
  opp_default_pipeline: 'No',

  // Call Log Defaults
  call_default_type: 'Log a Call',
  call_default_source: 'Reach Hunting',
  call_default_agenda: 'Demo',
  call_default_pipeline: 'No',
  call_default_comments: 'Done',

  // KYC Defaults (never invent phone/email/address/PIN!)
  kyc_default_platform: 'Practo Marketplace',
  kyc_default_opd: 500,
  kyc_default_channels: 'Practo',
  kyc_default_marketing_pct: 25,
  kyc_default_patients_pct: 25,
  kyc_default_user_type: 'New User',
  kyc_default_churned: 'No',
  kyc_default_software: 'No',
  kyc_default_staff_count: 5,

  // Targets & Limits
  daily_call_target: 40,
  daily_opp_target: 10,
  monthly_mrr_target: 250000,
  campaign_daily_limit: 100,
  require_approval_before_send: true,
  require_approval_before_spend: true,
  require_approval_before_delete: true,
  require_approval_before_share: true,
  notifications_enabled: true,

  // Extra channel keys (stored encrypted, masked on read)
  instagram_access_token: '',
  whatsapp_access_token: '',
  gmail_address: '',
  gmail_app_password: '',
  sarvam_api_key: '',
  openai_api_key: '',
  nemotron_api_key: '',
  gemini_api_key: '',
};

const APP_KEY_PREFIX = 'bantu:';

function getEncryptionKey() {
  const seed = process.env.BANTU_VAULT_SECRET || process.env.AUTH_TOKEN_SECRET || '';
  if (!seed) {
    // Ephemeral fallback avoids hard-coded secret; warn operator to set AUTH_TOKEN_SECRET
    return crypto.createHash('sha256').update(`bantu-local-${process.env.USER || 'runtime'}`).digest();
  }
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptSecret(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

export function decryptSecret(stored) {
  if (!stored || typeof stored !== 'string') return '';
  if (!stored.startsWith('enc:v1:')) return stored;
  const parts = stored.split(':');
  if (parts.length !== 5) return '';
  try {
    const iv = Buffer.from(parts[2], 'base64');
    const tag = Buffer.from(parts[3], 'base64');
    const data = Buffer.from(parts[4], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function readRawSetting(key) {
  try {
    const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(`${APP_KEY_PREFIX}${key}`);
    return row ? row.value : undefined;
  } catch {
    return undefined;
  }
}

function writeRawSetting(key, value) {
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(`${APP_KEY_PREFIX}${key}`, String(value ?? ''));
}

function parseTyped(raw, defaultVal) {
  if (raw === undefined || raw === null) return defaultVal;
  if (typeof defaultVal === 'boolean') return raw === 'true' || raw === '1';
  if (typeof defaultVal === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : defaultVal;
  }
  return String(raw);
}

/** Internal decrypted read (server-side services only — NEVER send raw to browser!) */
export function getBantuSettingsInternal() {
  const out = { ...DEFAULT_BANTU_SETTINGS };
  for (const key of Object.keys(DEFAULT_BANTU_SETTINGS)) {
    const raw = readRawSetting(key);
    if (SECRET_KEYS.has(key)) {
      const dec = raw ? decryptSecret(raw) : '';
      out[key] = dec;
    } else if (raw !== undefined) {
      out[key] = parseTyped(raw, DEFAULT_BANTU_SETTINGS[key]);
    }
  }
  // Env fallbacks when settings field is blank (never hard-coded!)
  if (!out.redash_api_key && process.env.REDASH_API_KEY) out.redash_api_key = process.env.REDASH_API_KEY;
  if (!out.redash_4328_api_key && process.env.REDASH_4328_API_KEY) out.redash_4328_api_key = process.env.REDASH_4328_API_KEY;
  if (!out.redash_27314_api_key && process.env.REDASH_27314_API_KEY) out.redash_27314_api_key = process.env.REDASH_27314_API_KEY;
  if (!out.redash_27313_api_key && process.env.REDASH_27313_API_KEY) out.redash_27313_api_key = process.env.REDASH_27313_API_KEY;
  if (!out.amoga_session_cookie && process.env.AMOGA_SESSION_COOKIE) out.amoga_session_cookie = process.env.AMOGA_SESSION_COOKIE;
  if (!out.amoga_api_token && process.env.AMOGA_API_TOKEN) out.amoga_api_token = process.env.AMOGA_API_TOKEN;
  if (!out.crm_vault_password && process.env.CRM_PASSWORD) out.crm_vault_password = process.env.CRM_PASSWORD;
  if (!out.whatsapp_access_token && process.env.WHATSAPP_ACCESS_TOKEN) out.whatsapp_access_token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!out.sarvam_api_key && process.env.SARVAM_VOICE_API_KEY) out.sarvam_api_key = process.env.SARVAM_VOICE_API_KEY;
  if (!out.nemotron_api_key && process.env.NVIDIA_NEMOTRON_API_KEY) out.nemotron_api_key = process.env.NVIDIA_NEMOTRON_API_KEY;
  if (!out.gemini_api_key && process.env.GEMINI_API_KEY) out.gemini_api_key = process.env.GEMINI_API_KEY;
  return out;
}

/** Public masked read (safe for UI API responses) */
export function getBantuSettingsMasked() {
  const internal = getBantuSettingsInternal();
  const masked = {};
  const secretConfigured = {};
  for (const [k, v] of Object.entries(internal)) {
    if (SECRET_KEYS.has(k)) {
      secretConfigured[k] = Boolean(v);
      masked[k] = v ? '••••••••' : '';
    } else {
      masked[k] = v;
    }
  }
  return {
    settings: masked,
    secretConfigured,
    vaultEncryptionConfigured: Boolean(process.env.BANTU_VAULT_SECRET || process.env.AUTH_TOKEN_SECRET),
  };
}

export function saveBantuSettings(updates = {}, actorName = 'Admin') {
  const changed = [];
  for (const [k, v] of Object.entries(updates)) {
    if (!(k in DEFAULT_BANTU_SETTINGS)) continue;
    if (SECRET_KEYS.has(k)) {
      if (v === '••••••••' || v === undefined || v === null) continue;
      if (v === '') {
        writeRawSetting(k, '');
      } else {
        writeRawSetting(k, encryptSecret(v));
      }
      changed.push(`${k}(secret)`);
    } else {
      writeRawSetting(k, typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v));
      changed.push(k);
    }
  }
  logEvent({
    type: 'info',
    category: 'settings',
    message: `Bantu Settings updated (${changed.length} field(s)) by ${actorName}`,
    detail: changed.join(', '),
  });
  return getBantuSettingsMasked();
}
