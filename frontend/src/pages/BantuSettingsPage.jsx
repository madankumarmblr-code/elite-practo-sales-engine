import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';

export default function BantuSettingsPage() {
  const [settings, setSettings] = useState({});
  const [secretCfg, setSecretCfg] = useState({});
  const [vaultOk, setVaultOk] = useState(false);
  const [exclusions, setExclusions] = useState([]);
  const [exclForm, setExclForm] = useState({ kind: 'phone', value: '', reason: '' });
  const [redashStatus, setRedashStatus] = useState(null);
  const [amogaStatus, setAmogaStatus] = useState(null);
  const [integrations, setIntegrations] = useState([]);
  const [myPrefs, setMyPrefs] = useState({
    slackUserId: '', whatsappNumber: '', gmailEmail: '',
    userSettings: { theme: 'light', defaultPage: 'dashboard', defaultCity: '', defaultZone: '', googleCalendarId: 'primary', notifySlack: true, notifyGmail: true, notifyWhatsapp: false, notifyCalendar: true },
  });
  const [testMsg, setTestMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [me, ints] = await Promise.allSettled([
        api.getMyUserSettings(),
        api.getIntegrations(),
      ]);
      if (me.status === 'fulfilled' && me.value) setMyPrefs(me.value);
      if (ints.status === 'fulfilled' && Array.isArray(ints.value)) setIntegrations(ints.value);

      const [s, e, r, a] = await Promise.allSettled([
        api.bantuGetSettings(),
        api.bantuGetExclusions(),
        api.bantuRedashStatus(),
        api.bantuAmogaStatus(),
      ]);
      if (s.status === 'fulfilled') {
        setSettings(s.value.settings || {});
        setSecretCfg(s.value.secretConfigured || {});
        setVaultOk(Boolean(s.value.vaultEncryptionConfigured));
      }
      if (e.status === 'fulfilled') setExclusions(e.value.items || []);
      if (r.status === 'fulfilled') setRedashStatus(r.value);
      if (a.status === 'fulfilled') setAmogaStatus(a.value);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  async function handleSaveMyPrefs(e) {
    e.preventDefault();
    setMsg(''); setError('');
    try {
      const saved = await api.saveMyUserSettings(myPrefs);
      setMyPrefs(saved);
      if (saved.userSettings?.theme) {
        document.documentElement.setAttribute('data-theme', saved.userSettings.theme);
        try { localStorage.setItem('bantu-theme', saved.userSettings.theme); } catch {}
      }
      setMsg('Your personal user settings & notification channels have been saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleTestProvider(provider) {
    setTestMsg(`Testing ${provider}...`);
    try {
      const r = await api.testIntegration(provider);
      setTestMsg(`${provider}: ${r.message || (r.success ? 'Connected' : 'Check config')}`);
    } catch (err) {
      setTestMsg(`${provider}: ${err.message}`);
    }
  }

  useEffect(() => { load(); }, [load]);

  const setField = (k, v) => setSettings((prev) => ({ ...prev, [k]: v }));

  async function handleSave(e) {
    e.preventDefault();
    setMsg(''); setError('');
    try {
      const res = await api.bantuSaveSettings(settings);
      setSettings(res.settings || {});
      setSecretCfg(res.secretConfigured || {});
      setMsg('Settings saved securely (secrets encrypted with AES-256-GCM).');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddExcl(e) {
    e.preventDefault();
    if (!exclForm.value.trim()) return;
    try {
      await api.bantuAddExclusion(exclForm);
      setExclForm({ kind: 'phone', value: '', reason: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const Field = ({ k, label, type = 'text' }) => (
    <div>
      <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>
        {label} {secretCfg[k] ? <span className="badge badge-teal">saved</span> : null}
      </label>
      <input
        data-testid={`setting-${k}`}
        className="input"
        type={type}
        value={settings[k] ?? ''}
        onChange={(e) => setField(k, type === 'number' ? Number(e.target.value) : e.target.value)}
      />
    </div>
  );

  return (
    <div className="fade-in" data-testid="bantu-settings-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Bantu Settings &amp; Credential Vault</h1>
          <p className="text-sm text-secondary mt-1">
            Zero hard-coded API keys. Secrets are AES-256-GCM encrypted at rest ({vaultOk ? 'AUTH_TOKEN_SECRET active' : 'set AUTH_TOKEN_SECRET in env for production'}).
          </p>
        </div>
      </div>

      {msg && <div className="alert alert-success mb-4" data-testid="settings-saved-msg">{msg}</div>}
      {error && <div className="alert alert-error mb-4">{error}</div>}

      {/* Per-User Personal Settings & Notification Channels */}
      <form onSubmit={handleSaveMyPrefs} className="card mb-4" style={{ padding: 18 }} data-testid="my-user-settings-card">
        <h2 className="section-title mb-3">My User Settings &amp; Alert Channels</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>Slack User ID</label>
            <input data-testid="my-slack-id" className="input" placeholder="e.g. U0123456" value={myPrefs.slackUserId || ''} onChange={(e) => setMyPrefs({ ...myPrefs, slackUserId: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>Gmail Address</label>
            <input data-testid="my-gmail-email" className="input" type="email" value={myPrefs.gmailEmail || ''} onChange={(e) => setMyPrefs({ ...myPrefs, gmailEmail: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>WhatsApp Number</label>
            <input data-testid="my-wa-number" className="input" value={myPrefs.whatsappNumber || ''} onChange={(e) => setMyPrefs({ ...myPrefs, whatsappNumber: e.target.value })} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>Google Calendar ID</label>
            <input data-testid="my-calendar-id" className="input" value={myPrefs.userSettings?.googleCalendarId || 'primary'} onChange={(e) => setMyPrefs({ ...myPrefs, userSettings: { ...myPrefs.userSettings, googleCalendarId: e.target.value } })} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>Default City</label>
            <input className="input" value={myPrefs.userSettings?.defaultCity || ''} onChange={(e) => setMyPrefs({ ...myPrefs, userSettings: { ...myPrefs.userSettings, defaultCity: e.target.value } })} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4 }}>Theme Preference</label>
            <select data-testid="my-theme-select" className="input" value={myPrefs.userSettings?.theme || 'light'} onChange={(e) => setMyPrefs({ ...myPrefs, userSettings: { ...myPrefs.userSettings, theme: e.target.value } })}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 12, fontSize: 12 }}>
          {[['notifySlack', 'Slack alerts'], ['notifyGmail', 'Gmail alerts'], ['notifyCalendar', 'Google Calendar sync'], ['notifyWhatsapp', 'WhatsApp alerts']].map(([k, lbl]) => (
            <label key={k} className="flex items-center gap-2">
              <input type="checkbox" checked={Boolean(myPrefs.userSettings?.[k])} onChange={(e) => setMyPrefs({ ...myPrefs, userSettings: { ...myPrefs.userSettings, [k]: e.target.checked } })} /> {lbl}
            </label>
          ))}
        </div>
        <button type="submit" data-testid="my-user-settings-save" className="btn btn-primary btn-sm mt-3">Save My Preferences</button>
      </form>

      {/* Connected Integrations Matrix (Slack, Gmail, Google Calendar, Sheets, Sarvam, WhatsApp, etc.) */}
      <div className="card mb-4" style={{ padding: 18 }} data-testid="integrations-matrix-card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title">Connected Integrations ({integrations.length})</h2>
          {testMsg && <span className="text-xs mono-metric">{testMsg}</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
          {integrations.map((it) => (
            <div key={it.provider} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-card-hover)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <div>
                <div className="font-bold">{it.label}</div>
                <div className="text-xs text-muted">{it.category} · {it.status}</div>
              </div>
              <button type="button" data-testid={`test-int-${it.provider}`} className="btn btn-secondary btn-sm" onClick={() => handleTestProvider(it.provider)}>Test</button>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-3">Redash, Google Sheets &amp; Amoga Sources</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            <Field k="redash_base_url" label="Redash Base URL" />
            <Field k="redash_api_key" label="Redash Default API Key" type="password" />
            <Field k="redash_4328_api_key" label="Redash 4328 (Inventory) Key" type="password" />
            <Field k="redash_27314_api_key" label="Redash 27314 (Keywords) Key" type="password" />
            <Field k="redash_27313_api_key" label="Redash 27313 (City-Zone-Loc) Key" type="password" />
            <Field k="slot_blocking_sheet_url" label="Slot-Blocking Google Sheet URL" />
            <Field k="automation_sheet_url" label="Automation Google Sheet URL" />
            <Field k="amoga_dashboard_hunting_url" label="Amoga Reach Hunting URL" />
            <Field k="amoga_dashboard_outcomes_url" label="Amoga Demo Outcomes URL" />
            <Field k="amoga_session_cookie" label="Amoga Session Cookie (Optional)" type="password" />
          </div>
          {redashStatus && (
            <div className="text-xs text-secondary mt-3">
              Redash Queries: {redashStatus.queries.map((q) => `${q.queryId} (${q.configured ? 'key set' : 'needs key'})`).join(' · ')}
              {amogaStatus && <> | Amoga Auth: {amogaStatus.authConfigured ? 'configured' : 'needs cookie/Playwright login'}</>}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-3">CRM Credentials Vault (Playwright Session)</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            <Field k="crm_base_url" label="CRM URL" />
            <Field k="crm_vault_username" label="CRM Username" />
            <Field k="crm_vault_password" label="CRM Password (Encrypted)" type="password" />
            <Field k="crm_vault_expected_account" label="Verified Signed-In Account" />
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <h2 className="section-title mb-3">SOP, Cooling, Opportunity, Call &amp; KYC Defaults</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            <Field k="sop_days" label="SOP Hold Days (Reach)" type="number" />
            <Field k="cooling_days" label="Cooling Period Days" type="number" />
            <Field k="ufr_default_tat_hours" label="UFR/Hunting TAT (hours)" type="number" />
            <Field k="special_block_tat_hours" label="Special Block TAT (hours)" type="number" />
            <Field k="prime_ufr_min_mrr" label="Prime UFR Min MRR (₹)" type="number" />
            <Field k="special_approver_name" label="Special Approver Name" />
            <Field k="opp_default_product" label="Default Product" />
            <Field k="opp_default_stage" label="Default Stage" />
            <Field k="opp_default_interest" label="Default Interest (1-10)" type="number" />
            <Field k="opp_default_video_by" label="Video Shoot By" />
            <Field k="call_default_agenda" label="Call Agenda Default" />
            <Field k="call_default_comments" label="Call Comments Default" />
            <Field k="kyc_default_platform" label="KYC Platform" />
            <Field k="kyc_default_opd" label="KYC OPD" type="number" />
            <Field k="kyc_default_marketing_pct" label="KYC Marketing %" type="number" />
            <Field k="kyc_default_patients_pct" label="KYC Patients %" type="number" />
            <Field k="kyc_default_staff_count" label="KYC Staff Count" type="number" />
            <Field k="daily_call_target" label="Daily Call Target" type="number" />
            <Field k="daily_opp_target" label="Daily Opp Target" type="number" />
            <Field k="monthly_mrr_target" label="Monthly MRR Target (₹)" type="number" />
          </div>
          <div style={{ marginTop: 16 }}>
            <button type="submit" data-testid="bantu-settings-save" className="btn btn-primary">Save All Settings</button>
          </div>
        </div>
      </form>

      {/* Exclusion List / Do-Not-Contact */}
      <div className="card mt-4" style={{ padding: 18 }}>
        <h2 className="section-title mb-3">Opt-Out &amp; Exclusion List ({exclusions.length})</h2>
        <form onSubmit={handleAddExcl} style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <select className="input" style={{ width: 120 }} value={exclForm.kind} onChange={(e) => setExclForm({ ...exclForm, kind: e.target.value })}>
            <option value="phone">phone</option><option value="email">email</option><option value="fab_id">fab_id</option><option value="clinic">clinic</option>
          </select>
          <input data-testid="excl-value" className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Value to exclude..." value={exclForm.value} onChange={(e) => setExclForm({ ...exclForm, value: e.target.value })} />
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Reason (opt-out, existing client...)" value={exclForm.reason} onChange={(e) => setExclForm({ ...exclForm, reason: e.target.value })} />
          <button type="submit" data-testid="excl-add-btn" className="btn btn-secondary">Add</button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {exclusions.map((x) => (
            <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', borderRadius: 8, background: 'var(--bg-card-hover)', fontSize: 12 }}>
              <span><span className="badge badge-teal">{x.kind}</span> <strong>{x.value}</strong> — {x.reason}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.bantuDeleteExclusion(x.id).then(load)}>Remove</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
