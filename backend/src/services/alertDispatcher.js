import { nanoid } from 'nanoid';
import nodemailer from 'nodemailer';
import db from '../db/db.js';
import { metaWhatsAppService } from './metaWhatsApp.js';
import { logEvent } from './logger.js';

const now = () => new Date().toISOString();

function readIntegration(provider) {
  try {
    const row = db.prepare('SELECT config, secrets, enabled FROM api_integrations WHERE provider = ?').get(provider);
    if (!row) return { config: {}, secrets: {}, enabled: false };
    return {
      config: JSON.parse(row.config || '{}'),
      secrets: JSON.parse(row.secrets || '{}'),
      enabled: row.enabled === 1,
    };
  } catch {
    return { config: {}, secrets: {}, enabled: false };
  }
}

export function getSlackCredentials() {
  const { config, secrets } = readIntegration('slack_alerts');
  const webhookUrl =
    (secrets.webhookUrl && secrets.webhookUrl !== '••••••••' ? secrets.webhookUrl : '') ||
    config.webhookUrl ||
    process.env.SLACK_WEBHOOK_URL ||
    '';
  const botToken =
    (secrets.botToken && secrets.botToken !== '••••••••' ? secrets.botToken : '') ||
    process.env.SLACK_BOT_TOKEN ||
    '';
  const channelName = config.channelName || process.env.SLACK_CHANNEL || '#practo-sales-alerts';
  return { webhookUrl: webhookUrl.trim(), botToken: botToken.trim(), channelName: channelName.trim() };
}

export function getGmailCredentials() {
  const { config, secrets } = readIntegration('gmail_smtp');
  const host = config.host || process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(config.port || process.env.SMTP_PORT || 465);
  const secure = config.secure !== undefined ? Boolean(config.secure) : port === 465;
  const user = (config.user || process.env.GMAIL_USER || process.env.SMTP_USER || '').trim();
  const pass =
    ((secrets.pass && secrets.pass !== '••••••••' ? secrets.pass : '') ||
      process.env.GMAIL_APP_PASSWORD ||
      process.env.SMTP_PASS ||
      '').trim();
  const fromName = (config.fromName || process.env.EMAIL_FROM_NAME || 'Practo Sales Engine').trim();
  const appsScriptWebhookUrl = (config.appsScriptWebhookUrl || process.env.GMAIL_WEBHOOK_URL || '').trim();
  return { host, port, secure, user, pass, fromName, appsScriptWebhookUrl };
}

export function getAlertChannelsStatus() {
  const slack = getSlackCredentials();
  const gmail = getGmailCredentials();
  const wa = metaWhatsAppService.getConfig();
  return {
    in_app: { configured: true, label: 'In-App Notifications' },
    slack: {
      configured: Boolean(slack.webhookUrl || slack.botToken),
      mode: slack.webhookUrl ? 'webhook' : slack.botToken ? 'bot_token' : 'unconfigured',
      channel: slack.channelName,
    },
    whatsapp: {
      configured: Boolean(wa.accessToken && wa.phoneNumberId),
      mode: wa.accessToken && wa.phoneNumberId ? 'meta_cloud_api' : 'wa_me_fallback',
    },
    gmail: {
      configured: Boolean((gmail.user && gmail.pass) || gmail.appsScriptWebhookUrl),
      mode: gmail.user && gmail.pass ? 'smtp_gmail' : gmail.appsScriptWebhookUrl ? 'apps_script_webhook' : 'unconfigured',
      sender: gmail.user || null,
    },
  };
}

export async function sendSlackAlert({ title, message, fields = [], channel = '', webhookUrl = '' } = {}) {
  const creds = getSlackCredentials();
  const targetWebhook = String(webhookUrl || creds.webhookUrl || '').trim();
  const targetChannel = String(channel || creds.channelName || '#practo-sales-alerts').trim();

  const fieldBlocks = fields
    .filter((f) => f && f.label && f.value)
    .map((f) => ({ type: 'mrkdwn', text: `*${f.label}:*\n${f.value}` }));

  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: String(title || 'Practo Sales Alert').slice(0, 140), emoji: true } },
    { type: 'section', text: { type: 'mrkdwn', text: String(message || '') } },
    ...(fieldBlocks.length > 0 ? [{ type: 'section', fields: fieldBlocks.slice(0, 10) }] : []),
  ];

  const fallbackText = `${title || 'Practo Sales Alert'}\n${message || ''}`;

  if (targetWebhook) {
    const res = await fetch(targetWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: fallbackText, blocks }),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) throw new Error(`Slack webhook failed (${res.status}): ${text || 'unknown error'}`);
    return { ok: true, mode: 'webhook', channel: targetChannel };
  }

  if (creds.botToken) {
    const res = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ channel: targetChannel, text: fallbackText, blocks }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `Slack API error (${res.status})`);
    return { ok: true, mode: 'bot_token', channel: data.channel || targetChannel, ts: data.ts };
  }

  throw new Error('Slack is not configured. Add a Slack Webhook URL or Bot Token in API & Storage.');
}

export async function sendGmailAlert({ to, subject, text, html = '' } = {}) {
  const recipient = String(to || '').trim();
  if (!recipient) throw new Error('Recipient email ("to") is required for Gmail alert');

  const creds = getGmailCredentials();

  if (creds.appsScriptWebhookUrl) {
    const res = await fetch(creds.appsScriptWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: recipient, subject, text, html }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Gmail webhook error (${res.status}): ${errTxt}`);
    }
    return { ok: true, mode: 'apps_script_webhook', to: recipient };
  }

  if (creds.user && creds.pass) {
    const transporter = nodemailer.createTransport({
      host: creds.host,
      port: creds.port,
      secure: creds.secure,
      auth: { user: creds.user, pass: creds.pass },
    });

    const info = await transporter.sendMail({
      from: `"${creds.fromName}" <${creds.user}>`,
      to: recipient,
      subject: String(subject || 'Practo Sales AI Alert'),
      text: String(text || ''),
      html: html || undefined,
    });
    return { ok: true, mode: 'smtp_gmail', to: recipient, messageId: info.messageId };
  }

  throw new Error('Gmail / SMTP is not configured. Add Gmail address + App Password (or Apps Script Webhook) in API & Storage.');
}

export async function sendWhatsAppAlert({ toPhone, message, clinicName = 'Sales Team' } = {}) {
  const phone = String(toPhone || '').trim();
  if (!phone) throw new Error('Recipient phone is required for WhatsApp alert');
  const res = await metaWhatsAppService.sendTextMessage({
    toPhone: phone,
    message,
    clinicName,
  });
  return {
    ok: true,
    mode: res.mode,
    status: res.status,
    waLink: res.waLink || null,
    messageId: res.messageId || null,
  };
}

export function createInAppNotification({ title, message, type = 'info', link = '' }) {
  const id = `notif_${nanoid(10)}`;
  db.prepare(`
    INSERT INTO notifications (id, title, message, type, link, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(id, String(title || 'Notification'), String(message || ''), type, link, now());
  return id;
}

export async function dispatchMultiChannelAlert({
  channels = ['in_app'],
  userId = '',
  userName = '',
  toEmail = '',
  toPhone = '',
  slackChannel = '',
  title = 'Practo Sales Alert',
  message = '',
  fields = [],
  link = '',
  type = 'info',
} = {}) {
  const normalized = Array.isArray(channels) ? [...new Set(channels.map((c) => String(c).toLowerCase().trim()))] : ['in_app'];
  if (normalized.length === 0) normalized.push('in_app');

  // Resolve user contact routing if userId / userName supplied
  let resolvedEmail = toEmail;
  let resolvedPhone = toPhone;
  let resolvedSlack = slackChannel;
  if ((userId || userName) && (!resolvedEmail || !resolvedPhone)) {
    try {
      const userRow = userId
        ? db.prepare('SELECT email, phone, gmail_email, whatsapp_number, slack_user_id FROM users WHERE id = ?').get(userId)
        : db.prepare('SELECT email, phone, gmail_email, whatsapp_number, slack_user_id FROM users WHERE lower(name) = ?').get(String(userName).toLowerCase());
      if (userRow) {
        if (!resolvedEmail) resolvedEmail = userRow.gmail_email || userRow.email || '';
        if (!resolvedPhone) resolvedPhone = userRow.whatsapp_number || userRow.phone || '';
        if (!resolvedSlack && userRow.slack_user_id) resolvedSlack = userRow.slack_user_id;
      }
    } catch {}
  }

  const results = {};

  await Promise.all(
    normalized.map(async (ch) => {
      try {
        if (ch === 'in_app') {
          const notifId = createInAppNotification({ title, message, type, link });
          results.in_app = { ok: true, id: notifId };
        } else if (ch === 'slack') {
          results.slack = await sendSlackAlert({ title, message, fields, channel: resolvedSlack });
        } else if (ch === 'whatsapp') {
          results.whatsapp = await sendWhatsAppAlert({
            toPhone: resolvedPhone,
            message: `*${title}*\n${message}`,
            clinicName: userName || 'Practo Sales Rep',
          });
        } else if (ch === 'gmail' || ch === 'email') {
          const htmlRows = fields
            .filter((f) => f && f.label && f.value)
            .map((f) => `<tr><td style="padding:6px 10px;border:1px solid #e2e8f0;font-weight:700">${f.label}</td><td style="padding:6px 10px;border:1px solid #e2e8f0">${f.value}</td></tr>`)
            .join('');
          const html = `<div style="font-family:sans-serif;max-width:600px"><h2 style="color:#1456FD;margin:0 0 8px">${title}</h2><p style="white-space:pre-wrap;color:#1e293b">${message}</p>${htmlRows ? `<table style="border-collapse:collapse;margin-top:12px">${htmlRows}</table>` : ''}</div>`;
          results[ch] = await sendGmailAlert({ to: resolvedEmail, subject: title, text: message, html });
        }
      } catch (err) {
        results[ch] = { ok: false, error: err.message };
      }
    })
  );

  logEvent({
    type: 'info',
    category: 'alerts',
    message: `Alert dispatched (${normalized.join(', ')}): ${title}`,
    meta: { userId, userName, results },
  });

  return { results, resolved: { email: resolvedEmail, phone: resolvedPhone, slack: resolvedSlack } };
}
