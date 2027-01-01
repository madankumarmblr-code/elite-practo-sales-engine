import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';

const STAGES = ['Prospecting', 'Demo Completed', 'Follow-up', 'Closed Won', 'Closed Lost'];

export default function OpportunitiesPage() {
  const [tab, setTab] = useState('kanban');
  const [items, setItems] = useState([]);
  const [calls, setCalls] = useState([]);
  const [totalMrr, setTotalMrr] = useState(0);
  const [ownerFilter, setOwnerFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sopMsg, setSopMsg] = useState(null);
  const [aiPitch, setAiPitch] = useState(null);
  const [aiBusyId, setAiBusyId] = useState('');
  const [error, setError] = useState('');

  // Create Opportunity Form
  const [form, setForm] = useState({
    fab_id: '', clinic_name: '', doctor_name: '', product: 'Reach Spotlight',
    slot_position: '1', city: '', zone: '', locality: '', keyword: '',
    mrr: '', stage: 'Demo Completed', interest_score: 10, video_shoot_by: 'Doctor', pipeline: 'No',
  });

  // Create Call Log Form
  const [callForm, setCallForm] = useState({
    fab_id: '', clinic_name: '', product: 'Reach Spotlight', call_type: 'Log a Call',
    agenda: 'Demo', stage: 'Demo Completed', mrr: '', pipeline: 'No', comments: 'Done', disposition: '', next_follow_up_at: '',
  });

  const load = useCallback(async () => {
    try {
      const [oRes, cRes] = await Promise.all([
        api.bantuGetOpportunities({ owner: ownerFilter, q: search }),
        api.bantuGetCallLogs(),
      ]);
      setItems(oRes.items || []);
      setTotalMrr(oRes.totalMrr || 0);
      setCalls(cRes.items || []);
    } catch (err) {
      setError(err.message);
    }
  }, [ownerFilter, search]);

  useEffect(() => { load(); }, [load]);

  async function handleCheckSop() {
    setSopMsg(null);
    const res = await api.bantuCheckSop({ fabId: form.fab_id, clinicName: form.clinic_name, product: form.product });
    setSopMsg(res);
  }

  async function handleCreateOpp(e) {
    e.preventDefault();
    setError('');
    try {
      await api.bantuCreateOpportunity({ ...form, mrr: Number(form.mrr) || 0 });
      setForm({ ...form, fab_id: '', clinic_name: '', doctor_name: '', mrr: '' });
      setSopMsg(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMoveStage(id, stage) {
    await api.bantuUpdateOpportunity(id, { stage });
    load();
  }

  async function handleAiPitch(o) {
    setAiBusyId(o.id); setAiPitch(null); setError('');
    try {
      const r = await api.bantuNemotronApproach({
        clinicName: o.clinic_name, doctorName: o.doctor_name, city: o.city, zone: o.zone,
        keyword: o.keyword, product: o.product, mrr: o.mrr, stage: o.stage, ufrStatus: o.ufr_status,
      });
      setAiPitch({ clinic: o.clinic_name, text: r.plan, meta: `${r.model} (${r.latencyMs}ms)` });
    } catch (err) {
      setError(err.message);
    } finally {
      setAiBusyId('');
    }
  }

  async function handleLogCall(e) {
    e.preventDefault();
    setError('');
    try {
      await api.bantuCreateCallLog({ ...callForm, mrr: Number(callForm.mrr) || 0 });
      setCallForm({ ...callForm, fab_id: '', clinic_name: '', mrr: '', disposition: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="fade-in" data-testid="opportunities-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Opportunities &amp; Structured Call Logs</h1>
          <p className="text-sm text-secondary mt-1">
            {items.length} real opportunities · Pipeline MRR ₹{totalMrr.toLocaleString('en-IN')} · {calls.length} logged calls
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" data-testid="opp-tab-kanban" className={`btn ${tab === 'kanban' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('kanban')}>Kanban</button>
          <button type="button" data-testid="opp-tab-calls" className={`btn ${tab === 'calls' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('calls')}>Call Log</button>
          <a data-testid="opp-export-csv" className="btn btn-secondary" href={api.bantuExportOpportunitiesUrl()}>Export CSV</a>
        </div>
      </div>

      {error && <div className="alert alert-error mb-4" data-testid="opp-error">{error}</div>}
      {aiPitch && (
        <div className="card mb-4" style={{ padding: 16 }} data-testid="opp-ai-pitch-card">
          <div className="flex items-center justify-between mb-2">
            <strong>Nemotron AI Pitch — {aiPitch.clinic} <span className="text-xs text-muted">({aiPitch.meta})</span></strong>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAiPitch(null)}>Close</button>
          </div>
          <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', margin: 0 }}>{aiPitch.text}</pre>
        </div>
      )}

      {/* Quick Create Opportunity Form */}
      <form onSubmit={handleCreateOpp} className="card mb-4" style={{ padding: 16 }}>
        <div className="font-bold text-sm mb-2">Create Opportunity (15-day SOP checked automatically)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
          <input data-testid="opp-fab-id" className="input" placeholder="Fab ID" value={form.fab_id} onChange={(e) => setForm({ ...form, fab_id: e.target.value })} />
          <input data-testid="opp-clinic-name" className="input" placeholder="Clinic Name *" required value={form.clinic_name} onChange={(e) => setForm({ ...form, clinic_name: e.target.value })} />
          <input data-testid="opp-doctor-name" className="input" placeholder="Doctor Name" value={form.doctor_name} onChange={(e) => setForm({ ...form, doctor_name: e.target.value })} />
          <select data-testid="opp-product" className="input" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })}>
            <option>Reach Spotlight</option><option>Reach</option><option>Prime</option>
          </select>
          <input data-testid="opp-city" className="input" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <input data-testid="opp-zone" className="input" placeholder="Zone" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} />
          <input data-testid="opp-keyword" className="input" placeholder="Speciality / Keyword" value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} />
          <input data-testid="opp-mrr" className="input" type="number" placeholder="MRR (₹)" value={form.mrr} onChange={(e) => setForm({ ...form, mrr: e.target.value })} />
          <select data-testid="opp-stage" className="input" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button type="button" data-testid="opp-sop-check" className="btn btn-secondary" onClick={handleCheckSop}>Check SOP</button>
          <button type="submit" data-testid="opp-create-submit" className="btn btn-primary">Save Opportunity</button>
        </div>
        {sopMsg && (
          <div data-testid="opp-sop-result" className={`alert mt-2 ${sopMsg.eligible ? 'alert-success' : 'alert-warning'}`} style={{ fontSize: 12 }}>
            {sopMsg.eligible ? 'Eligible: ' : 'Blocked: '}{sopMsg.reason}
          </div>
        )}
      </form>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input data-testid="opp-filter-search" className="input" style={{ maxWidth: 260 }} placeholder="Search clinic, Fab ID, keyword..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <input data-testid="opp-filter-owner" className="input" style={{ maxWidth: 200 }} placeholder="Filter warrior/owner..." value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} />
      </div>

      {tab === 'kanban' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(210px, 1fr))', gap: 12, overflowX: 'auto' }}>
          {STAGES.map((st) => {
            const col = items.filter((i) => i.stage === st);
            return (
              <div key={st} className="card" style={{ padding: 12, minHeight: 260 }} data-testid={`opp-col-${st.toLowerCase().replace(/\s+/g, '-')}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <strong className="text-xs">{st}</strong>
                  <span className="badge badge-teal">{col.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {col.map((o) => (
                    <div key={o.id} style={{ padding: 10, borderRadius: 10, background: 'var(--bg-card-hover)', fontSize: 12 }}>
                      <div className="font-bold">{o.clinic_name}</div>
                      <div className="mono-metric text-xs text-muted">Fab: {o.fab_id || '—'} · {o.product}</div>
                      <div className="text-xs mt-1">₹{(Number(o.mrr) || 0).toLocaleString('en-IN')} · {o.city} {o.zone}</div>
                      <div className="text-xs text-secondary">Interest {o.interest_score}/10 · {o.ufr_status}</div>
                      <select
                        className="input mt-2"
                        style={{ padding: '4px 6px', fontSize: 11 }}
                        value={o.stage}
                        onChange={(e) => handleMoveStage(o.id, e.target.value)}
                      >
                        {STAGES.map((opt) => <option key={opt}>{opt}</option>)}
                      </select>
                      <button
                        type="button"
                        data-testid={`opp-ai-pitch-${o.id}`}
                        className="btn btn-secondary btn-sm w-full mt-2"
                        style={{ fontSize: 11 }}
                        disabled={aiBusyId === o.id}
                        onClick={() => handleAiPitch(o)}
                      >
                        {aiBusyId === o.id ? 'Thinking...' : 'Nemotron AI Pitch'}
                      </button>
                    </div>
                  ))}
                  {col.length === 0 && <div className="text-xs text-muted">Empty</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: 18 }}>
          <form onSubmit={handleLogCall} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8, marginBottom: 16 }}>
            <input data-testid="call-fab-id" className="input" placeholder="Fab ID" value={callForm.fab_id} onChange={(e) => setCallForm({ ...callForm, fab_id: e.target.value })} />
            <input data-testid="call-clinic-name" className="input" placeholder="Clinic Name *" required value={callForm.clinic_name} onChange={(e) => setCallForm({ ...callForm, clinic_name: e.target.value })} />
            <input data-testid="call-agenda" className="input" placeholder="Agenda" value={callForm.agenda} onChange={(e) => setCallForm({ ...callForm, agenda: e.target.value })} />
            <input data-testid="call-disposition" className="input" placeholder="Disposition" value={callForm.disposition} onChange={(e) => setCallForm({ ...callForm, disposition: e.target.value })} />
            <input data-testid="call-mrr" className="input" type="number" placeholder="MRR" value={callForm.mrr} onChange={(e) => setCallForm({ ...callForm, mrr: e.target.value })} />
            <input data-testid="call-comments" className="input" placeholder="Comments" value={callForm.comments} onChange={(e) => setCallForm({ ...callForm, comments: e.target.value })} />
            <input data-testid="call-followup" className="input" type="date" value={callForm.next_follow_up_at} onChange={(e) => setCallForm({ ...callForm, next_follow_up_at: e.target.value })} />
            <button type="submit" data-testid="call-log-submit" className="btn btn-primary">Log Call</button>
          </form>
          <div className="table-container">
            <table>
              <thead><tr><th>Date</th><th>Fab ID</th><th>Clinic</th><th>Product</th><th>Agenda</th><th>Disposition</th><th>MRR</th><th>Comments</th></tr></thead>
              <tbody>
                {calls.map((c) => (
                  <tr key={c.id}>
                    <td className="mono-metric text-xs">{(c.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                    <td className="mono-metric text-xs">{c.fab_id || '—'}</td>
                    <td>{c.clinic_name || c.to_number || '—'}</td>
                    <td>{c.product || '—'}</td>
                    <td>{c.agenda || '—'}</td>
                    <td>{c.disposition || c.outcome || '—'}</td>
                    <td className="mono-metric">₹{(Number(c.mrr) || 0).toLocaleString('en-IN')}</td>
                    <td className="text-xs">{c.comments || '—'}</td>
                  </tr>
                ))}
                {calls.length === 0 && <tr><td colSpan={8} className="text-muted text-sm">No call logs recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
