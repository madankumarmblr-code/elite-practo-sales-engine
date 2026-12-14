import React, { useState, useEffect, useCallback, startTransition } from 'react';
import { m } from 'motion/react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import { SPRINGS } from '../components/MotionPrimitives.jsx';

const CHANNEL_OPTIONS = [
  { id: 'in_app', label: 'In-App Bell' },
  { id: 'slack', label: 'Slack' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'gmail', label: 'Gmail' },
];

export default function SheetsRemindersPage({ onNavigate }) {
  const [tab, setTab] = useState('sheets'); // 'sheets' | 'reminders' | 'alerts'
  const [users, setUsers] = useState([]);
  const [channelsStatus, setChannelsStatus] = useState(null);
  const [notice, setNotice] = useState(null);

  // Sheets state
  const [groupBy, setGroupBy] = useState('user'); // 'user' | 'order' | 'name'
  const [userFilter, setUserFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [pipelineFilter, setPipelineFilter] = useState('all');
  const [sheetSearch, setSheetSearch] = useState('');
  const [overview, setOverview] = useState(null);
  const [loadingSheets, setLoadingSheets] = useState(true);
  const [syncingId, setSyncingId] = useState('');
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [sheetForm, setSheetForm] = useState({
    name: '',
    ownerUserId: '',
    ownerName: '',
    orderId: '',
    sheetUrl: '',
    categoryDefault: 'General',
    upsertLeads: true,
  });

  // Reminders state
  const [reminders, setReminders] = useState([]);
  const [remUserFilter, setRemUserFilter] = useState('all');
  const [remStatusFilter, setRemStatusFilter] = useState('all');
  const [remForm, setRemForm] = useState({
    userId: '',
    title: '',
    message: '',
    category: 'Follow-Up',
    pipelineStage: '',
    productLine: '',
    orderId: '',
    dueAt: new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16),
    channels: ['in_app', 'slack'],
    sendImmediately: false,
  });
  const [sendingRemId, setSendingRemId] = useState('');

  // Ad-hoc Alert sender state
  const [alertForm, setAlertForm] = useState({
    userId: '',
    toEmail: '',
    toPhone: '',
    slackChannel: '',
    title: '',
    message: '',
    channels: ['slack', 'whatsapp', 'gmail'],
  });
  const [sendingAlert, setSendingAlert] = useState(false);

  const showToast = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const loadOverview = useCallback(async () => {
    setLoadingSheets(true);
    try {
      const res = await api.getUserSheetsOverview({
        groupBy,
        user: userFilter,
        category: categoryFilter,
        pipeline: pipelineFilter,
        search: sheetSearch,
      });
      setOverview(res);
    } catch (err) {
      showToast('error', err.message || 'Failed to load Google Sheets overview');
    } finally {
      setLoadingSheets(false);
    }
  }, [groupBy, userFilter, categoryFilter, pipelineFilter, sheetSearch]);

  const loadReminders = useCallback(async () => {
    try {
      const res = await api.getReminders({ userId: remUserFilter, status: remStatusFilter });
      setReminders(res.reminders || []);
    } catch {}
  }, [remUserFilter, remStatusFilter]);

  useEffect(() => {
    api.getUsers().then((u) => setUsers(Array.isArray(u) ? u : [])).catch(() => {});
    api.getAlertChannels().then(setChannelsStatus).catch(() => {});
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  async function handleAddSheet(e) {
    e.preventDefault();
    try {
      const res = await api.createUserSheet(sheetForm);
      setShowAddSheet(false);
      setSheetForm({ name: '', ownerUserId: '', ownerName: '', orderId: '', sheetUrl: '', categoryDefault: 'General', upsertLeads: true });
      const count = res?.syncResult?.rowCount ?? 0;
      showToast(res?.syncResult?.ok === false ? 'info' : 'success', `Connected sheet "${res.sheet?.name}". Synced ${count} rows.`);
      await loadOverview();
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleSyncSheet(id) {
    setSyncingId(id);
    try {
      const res = await api.syncUserSheet(id, { upsertLeads: true });
      showToast('success', `Synced ${res.rowCount} rows & updated ${res.leadsUpserted} CRM leads.`);
      await loadOverview();
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setSyncingId('');
    }
  }

  async function handleDeleteSheet(id) {
    try {
      await api.deleteUserSheet(id);
      showToast('success', 'Sheet disconnected');
      await loadOverview();
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleCreateReminder(e) {
    e.preventDefault();
    try {
      const payload = {
        ...remForm,
        dueAt: remForm.dueAt ? new Date(remForm.dueAt).toISOString() : new Date().toISOString(),
      };
      await api.createReminder(payload);
      setRemForm((f) => ({ ...f, title: '', message: '', orderId: '' }));
      showToast('success', remForm.sendImmediately ? 'Reminder created and sent!' : 'Reminder scheduled!');
      await loadReminders();
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleSendReminder(id) {
    setSendingRemId(id);
    try {
      const res = await api.sendReminderNow(id, {});
      const summary = Object.entries(res.results || {})
        .map(([k, v]) => `${k}: ${v.ok ? 'sent' : v.error}`)
        .join(' · ');
      showToast('info', `Reminder dispatch → ${summary}`);
      await loadReminders();
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setSendingRemId('');
    }
  }

  async function handleDispatchDue() {
    try {
      const res = await api.dispatchDueReminders();
      showToast('success', `Dispatched ${res.dispatchedCount} due reminder(s).`);
      await loadReminders();
    } catch (err) {
      showToast('error', err.message);
    }
  }

  async function handleSendAdHocAlert(e) {
    e.preventDefault();
    setSendingAlert(true);
    try {
      const res = await api.sendAlert(alertForm);
      const summary = Object.entries(res.results || {})
        .map(([k, v]) => `${k}: ${v.ok ? 'sent' : v.error}`)
        .join(' · ');
      showToast('info', `Alert result → ${summary}`);
      setAlertForm((f) => ({ ...f, title: '', message: '' }));
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setSendingAlert(false);
    }
  }

  function prefillReminderFromRow(row) {
    setRemForm((f) => ({
      ...f,
      title: `Follow up: ${row.name}${row.orderId ? ` (${row.orderId})` : ''}`,
      message: `${row.follows ? `Follows: ${row.follows}\n` : ''}Pipeline: ${row.pipeline} | Line: ${row.lines || 'General'} | Category: ${row.category}`,
      category: row.category || 'Follow-Up',
      pipelineStage: row.pipeline || '',
      productLine: row.lines || '',
      orderId: row.orderId || '',
      channels: ['in_app', 'slack', 'whatsapp', 'gmail'],
    }));
    startTransition(() => setTab('reminders'));
  }

  function prefillAlertFromRow(row) {
    setAlertForm((f) => ({
      ...f,
      title: `Pipeline Alert: ${row.name} [${row.pipeline}]`,
      message: `Owner: ${row.owner}\nOrder: ${row.orderId || '—'}\nCategory: ${row.category}\nLines: ${row.lines || '—'}\nFollows: ${row.follows || '—'}`,
      toPhone: row.phone || f.toPhone,
      toEmail: row.email || f.toEmail,
    }));
    startTransition(() => setTab('alerts'));
  }

  const toggleChannel = (list, setter, ch) => {
    setter((prev) => {
      const exists = prev.channels.includes(ch);
      const next = exists ? prev.channels.filter((x) => x !== ch) : [...prev.channels, ch];
      return { ...prev, channels: next.length ? next : ['in_app'] };
    });
  };

  const sheets = overview?.sheets || [];
  const groups = overview?.groups || [];
  const facets = overview?.facets || { users: [], categories: [], pipelines: [], lines: [] };

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Google Sheets, Reminders &amp; Alerts Hub</h1>
          <p className="text-sm text-secondary mt-1">
            Order-, Name-, and User-wise Google Sheets with Pipeline, Follows, Lines &amp; Categories + Slack, WhatsApp &amp; Gmail senders
          </p>
        </div>

        <div className="tab-group">
          {[
            { id: 'sheets', label: `📊 Sheets (${sheets.length})` },
            { id: 'reminders', label: `⏰ Reminders (${reminders.length})` },
            { id: 'alerts', label: '📣 Slack / WA / Gmail' },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`tab-btn ${active ? 'active' : ''}`}
                onClick={() => startTransition(() => setTab(t.id))}
              >
                {active && <m.span layoutId="sheets-rem-tab-pill" className="tab-active-pill" transition={SPRINGS.snappy} />}
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className={`alert ${notice.type === 'error' ? 'alert-error' : notice.type === 'success' ? 'alert-success' : 'alert-info'}`}>
          {notice.text}
        </div>
      )}

      {/* Channel Readiness Strip */}
      {channelsStatus && (
        <div className="grid-4 mb-6">
          {[
            { key: 'slack', label: 'Slack Alerts', ok: channelsStatus.slack?.configured, detail: channelsStatus.slack?.channel || 'Configure in API & Storage' },
            { key: 'whatsapp', label: 'WhatsApp Alerts', ok: channelsStatus.whatsapp?.configured, detail: channelsStatus.whatsapp?.mode === 'meta_cloud_api' ? 'Meta Cloud API' : 'wa.me Fallback' },
            { key: 'gmail', label: 'Gmail / SMTP', ok: channelsStatus.gmail?.configured, detail: channelsStatus.gmail?.sender || 'Configure in API & Storage' },
            { key: 'in_app', label: 'In-App Bell', ok: true, detail: 'Active across all users' },
          ].map((c) => (
            <div key={c.key} className="card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{c.label}</div>
                <div className="text-xs text-muted truncate">{c.detail}</div>
              </div>
              <span className={`badge ${c.ok ? 'badge-green' : 'badge-yellow'}`}>{c.ok ? 'Ready' : 'Setup'}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'sheets' && (
        <>
          {/* Controls & Registered Sheets */}
          <div className="card mb-6" style={{ padding: '18px 20px' }}>
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-muted uppercase">Order / Group By:</span>
                {[
                  { id: 'user', label: 'User-wise' },
                  { id: 'order', label: 'Order-wise' },
                  { id: 'name', label: 'Name-wise' },
                ].map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`btn btn-sm ${groupBy === g.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setGroupBy(g.id)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {onNavigate && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('integrations')}>
                    Configure Slack / Gmail Keys
                  </button>
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAddSheet((v) => !v)}>
                  + Connect Google Sheet
                </button>
              </div>
            </div>

            {showAddSheet && (
              <form onSubmit={handleAddSheet} className="mb-4" style={{ padding: 16, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div className="grid-3" style={{ gap: 12 }}>
                  <div>
                    <label className="text-xs font-bold text-muted uppercase">Sheet Name</label>
                    <input className="input mt-1" required placeholder="e.g., Bangalore Q4 Pipeline Sheet" value={sheetForm.name} onChange={(e) => setSheetForm((f) => ({ ...f, name: e.target.value }))} />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-muted uppercase">Assigned User</label>
                    <select
                      className="input mt-1"
                      value={sheetForm.ownerUserId}
                      onChange={(e) => {
                        const u = users.find((x) => x.id === e.target.value);
                        setSheetForm((f) => ({ ...f, ownerUserId: e.target.value, ownerName: u?.name || '' }));
                      }}
                    >
                      <option value="">Use Sheet Owner Column / Unassigned</option>
                      {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-muted uppercase">Default Order ID (Optional)</label>
                    <input className="input mt-1" placeholder="e.g., ORD-2026-101" value={sheetForm.orderId} onChange={(e) => setSheetForm((f) => ({ ...f, orderId: e.target.value }))} />
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="text-xs font-bold text-muted uppercase">Google Sheet URL (Share link or CSV export URL)</label>
                    <input className="input mt-1 mono-metric" required placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0" value={sheetForm.sheetUrl} onChange={(e) => setSheetForm((f) => ({ ...f, sheetUrl: e.target.value }))} />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-muted uppercase">Default Category</label>
                    <input className="input mt-1" placeholder="e.g., Dermatology / Enterprise" value={sheetForm.categoryDefault} onChange={(e) => setSheetForm((f) => ({ ...f, categoryDefault: e.target.value }))} />
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input type="checkbox" checked={sheetForm.upsertLeads} onChange={(e) => setSheetForm((f) => ({ ...f, upsertLeads: e.target.checked }))} />
                    Auto-sync rows (Pipeline, Follows, Lines, Category) into CRM Leads
                  </label>
                  <div className="flex gap-2">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAddSheet(false)}>Cancel</button>
                    <button type="submit" className="btn btn-teal btn-sm">Connect &amp; Sync Sheet</button>
                  </div>
                </div>
              </form>
            )}

            {/* Filters */}
            <div className="grid-4" style={{ gap: 12 }}>
              <input className="input" placeholder="Search name, order, follows, lines..." value={sheetSearch} onChange={(e) => setSheetSearch(e.target.value)} />
              <select className="input" value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
                <option value="all">All Users ({facets.users.length})</option>
                {facets.users.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <select className="input" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">All Categories ({facets.categories.length})</option>
                {facets.categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select className="input" value={pipelineFilter} onChange={(e) => setPipelineFilter(e.target.value)}>
                <option value="all">All Pipelines ({facets.pipelines.length})</option>
                {facets.pipelines.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          {/* Connected Sheets List */}
          {sheets.length > 0 && (
            <div className="card mb-6">
              <h2 className="section-title mb-3">Connected Google Sheets</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {sheets.map((s) => (
                  <div key={s.id} className="flex items-center justify-between flex-wrap gap-3" style={{ padding: '12px 14px', borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{s.name}</div>
                      <div className="text-xs text-muted mt-0.5">
                        Owner: <strong>{s.owner_name}</strong> · Order: <strong>{s.order_id || 'Multi-order'}</strong> · Rows: <strong>{s.row_count}</strong>
                        {s.last_synced_at && ` · Last sync: ${new Date(s.last_synced_at).toLocaleString()}`}
                      </div>
                      {s.last_error && <div className="text-xs mt-1" style={{ color: '#DC2626' }}>Error: {s.last_error}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleSyncSheet(s.id)} disabled={syncingId === s.id}>
                        <EnterpriseIcon name="refresh" size={13} />
                        <span>{syncingId === s.id ? 'Syncing...' : 'Sync Now'}</span>
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteSheet(s.id)}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grouped Rows Showing Pipelines, Follows, Lines & Category */}
          {loadingSheets ? (
            <div className="card" style={{ padding: 40, textAlign: 'center' }}><div className="spinner" /></div>
          ) : groups.length === 0 ? (
            <div className="card" style={{ padding: 36, textAlign: 'center' }}>
              <p className="text-secondary text-sm">
                No synced Google Sheet rows yet. Click <strong>+ Connect Google Sheet</strong> above with any sheet containing columns like <code>Name</code>, <code>Order</code>, <code>User</code>, <code>Pipeline</code>, <code>Follows</code>, <code>Lines</code>, and <code>Category</code>.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {groups.map((grp) => (
                <div key={grp.key} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div className="flex items-center justify-between" style={{ padding: '14px 20px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                    <div className="flex items-center gap-2">
                      <span className="badge badge-blue">{groupBy.toUpperCase()}</span>
                      <h3 className="section-title">{grp.key}</h3>
                    </div>
                    <span className="mono-metric text-xs text-muted">{grp.count} records</span>
                  </div>
                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>Name / Clinic</th>
                          <th>Order ID</th>
                          <th>User</th>
                          <th>Category</th>
                          <th>Pipeline</th>
                          <th>Lines</th>
                          <th>Follows / Next Action</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grp.items.map((r, idx) => (
                          <tr key={`${r.sheetId}-${r.rowIndex}-${idx}`}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{r.name}</div>
                              <div className="text-xs text-muted">{r.city}{r.phone ? ` · ${r.phone}` : ''}</div>
                            </td>
                            <td className="mono-metric text-xs">{r.orderId || '—'}</td>
                            <td className="text-sm font-medium">{r.owner}</td>
                            <td><span className="badge badge-purple">{r.category || 'General'}</span></td>
                            <td><span className="badge badge-teal">{r.pipeline || r.normalizedStage}</span></td>
                            <td><span className="badge badge-gray">{r.lines || '—'}</span></td>
                            <td style={{ maxWidth: 260 }}>
                              <div className="text-xs" style={{ color: '#0F172A' }}>{r.follows || '—'}</div>
                              {r.followUpAt && <div className="mono-metric text-xs text-muted">Due: {r.followUpAt}</div>}
                            </td>
                            <td>
                              <div className="flex gap-1">
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => prefillReminderFromRow(r)}>⏰ Remind</button>
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => prefillAlertFromRow(r)}>📣 Alert</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'reminders' && (
        <div className="grid-2" style={{ gap: 20, alignItems: 'start' }}>
          <form onSubmit={handleCreateReminder} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex items-center justify-between">
              <h2 className="section-title">Schedule User Reminder</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDispatchDue}>Dispatch All Due</button>
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Assign To User</label>
              <select className="input mt-1" value={remForm.userId} onChange={(e) => setRemForm((f) => ({ ...f, userId: e.target.value }))}>
                <option value="">Current User</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Reminder Title</label>
              <input className="input mt-1" required placeholder="e.g., Follow up Dr. Sharma on Reach Renewal" value={remForm.title} onChange={(e) => setRemForm((f) => ({ ...f, title: e.target.value }))} />
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label className="text-xs font-bold text-muted uppercase">Category</label>
                <input className="input mt-1" value={remForm.category} onChange={(e) => setRemForm((f) => ({ ...f, category: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-bold text-muted uppercase">Due Date &amp; Time</label>
                <input type="datetime-local" className="input mt-1" value={remForm.dueAt} onChange={(e) => setRemForm((f) => ({ ...f, dueAt: e.target.value }))} />
              </div>
            </div>
            <div className="grid-3" style={{ gap: 10 }}>
              <input className="input" placeholder="Pipeline (e.g., proposal)" value={remForm.pipelineStage} onChange={(e) => setRemForm((f) => ({ ...f, pipelineStage: e.target.value }))} />
              <input className="input" placeholder="Line (e.g., Reach / Prime)" value={remForm.productLine} onChange={(e) => setRemForm((f) => ({ ...f, productLine: e.target.value }))} />
              <input className="input" placeholder="Order ID" value={remForm.orderId} onChange={(e) => setRemForm((f) => ({ ...f, orderId: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Message / Follow-Up Notes</label>
              <textarea className="input mt-1" rows={3} placeholder="Details sent to Slack, WhatsApp & Gmail..." value={remForm.message} onChange={(e) => setRemForm((f) => ({ ...f, message: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase mb-1" style={{ display: 'block' }}>Send Via Channels</label>
              <div className="flex flex-wrap gap-2">
                {CHANNEL_OPTIONS.map((ch) => {
                  const active = remForm.channels.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-teal' : 'btn-secondary'}`}
                      onClick={() => toggleChannel(remForm.channels, setRemForm, ch.id)}
                    >
                      {active ? '✓ ' : ''}{ch.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={remForm.sendImmediately} onChange={(e) => setRemForm((f) => ({ ...f, sendImmediately: e.target.checked }))} />
              Send immediately upon saving
            </label>
            <button type="submit" className="btn btn-primary">Save User Reminder</button>
          </form>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center justify-between flex-wrap gap-2" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <h2 className="section-title">User Reminders Queue</h2>
              <div className="flex gap-2">
                <select className="input" style={{ width: 'auto', padding: '5px 28px 5px 10px', fontSize: 12 }} value={remUserFilter} onChange={(e) => setRemUserFilter(e.target.value)}>
                  <option value="all">All Users</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <select className="input" style={{ width: 'auto', padding: '5px 28px 5px 10px', fontSize: 12 }} value={remStatusFilter} onChange={(e) => setRemStatusFilter(e.target.value)}>
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="sent">Sent</option>
                  <option value="done">Done</option>
                </select>
              </div>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {reminders.length === 0 ? (
                <p className="text-muted text-sm">No reminders found for this filter.</p>
              ) : (
                reminders.map((r) => (
                  <div key={r.id} style={{ padding: 12, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>{r.title}</div>
                        <div className="text-xs text-muted mt-0.5">
                          User: <strong>{r.user_name}</strong> · Category: <strong>{r.category}</strong> · Due: <span className="mono-metric">{new Date(r.due_at).toLocaleString()}</span>
                        </div>
                      </div>
                      <span className={`badge ${r.status === 'sent' ? 'badge-green' : r.status === 'done' ? 'badge-gray' : 'badge-yellow'}`}>
                        {r.status}
                      </span>
                    </div>
                    {r.message && <p className="text-xs text-secondary mt-2" style={{ whiteSpace: 'pre-wrap' }}>{r.message}</p>}
                    <div className="flex items-center justify-between flex-wrap gap-2 mt-3">
                      <div className="flex gap-1 flex-wrap">
                        {(r.channels || []).map((c) => <span key={c} className="badge badge-blue">{c}</span>)}
                      </div>
                      <div className="flex gap-2">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSendReminder(r.id)} disabled={sendingRemId === r.id}>
                          {sendingRemId === r.id ? 'Sending...' : 'Send Now'}
                        </button>
                        {r.status !== 'done' && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { await api.updateReminder(r.id, { status: 'done' }); loadReminders(); }}>
                            Done
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <form onSubmit={handleSendAdHocAlert} className="card" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="section-title">Multi-Channel Alert Sender (Slack · WhatsApp · Gmail · In-App)</h2>
          <div className="grid-2" style={{ gap: 12 }}>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Target Team User (auto-fills phone/email/Slack)</label>
              <select
                className="input mt-1"
                value={alertForm.userId}
                onChange={(e) => {
                  const u = users.find((x) => x.id === e.target.value);
                  setAlertForm((f) => ({
                    ...f,
                    userId: e.target.value,
                    toEmail: u?.gmailEmail || u?.email || f.toEmail,
                    toPhone: u?.whatsappNumber || u?.phone || f.toPhone,
                    slackChannel: u?.slackUserId || f.slackChannel,
                  }));
                }}
              >
                <option value="">Select user or enter manually below</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Slack Channel / User ID</label>
              <input className="input mt-1" placeholder="#practo-sales-alerts or @username" value={alertForm.slackChannel} onChange={(e) => setAlertForm((f) => ({ ...f, slackChannel: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">WhatsApp Phone</label>
              <input className="input mt-1 mono-metric" placeholder="+9198..." value={alertForm.toPhone} onChange={(e) => setAlertForm((f) => ({ ...f, toPhone: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-bold text-muted uppercase">Gmail / Email</label>
              <input className="input mt-1" type="email" placeholder="rep@practo.com" value={alertForm.toEmail} onChange={(e) => setAlertForm((f) => ({ ...f, toEmail: e.target.value }))} />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-muted uppercase">Alert Title</label>
            <input className="input mt-1" required placeholder="e.g., Slot Opening Alert — Indiranagar Dermatology Pos #1" value={alertForm.title} onChange={(e) => setAlertForm((f) => ({ ...f, title: e.target.value }))} />
          </div>
          <div>
            <label className="text-xs font-bold text-muted uppercase">Message</label>
            <textarea className="input mt-1" required rows={4} placeholder="Write alert content..." value={alertForm.message} onChange={(e) => setAlertForm((f) => ({ ...f, message: e.target.value }))} />
          </div>

          <div className="flex flex-wrap gap-2">
            {CHANNEL_OPTIONS.map((ch) => {
              const active = alertForm.channels.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-teal' : 'btn-secondary'}`}
                  onClick={() => toggleChannel(alertForm.channels, setAlertForm, ch.id)}
                >
                  {active ? '✓ ' : ''}{ch.label}
                </button>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={sendingAlert}>
              {sendingAlert ? 'Sending Alert...' : 'Send Multi-Channel Alert'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
