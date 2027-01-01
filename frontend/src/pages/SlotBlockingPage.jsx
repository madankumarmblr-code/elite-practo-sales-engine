import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';

export default function SlotBlockingPage() {
  const [rules, setRules] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [evalRes, setEvalRes] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    city: '', zone: '', keyword: '', position: '1', caseType: 'Hunting',
    paymentReceived: false, paymentLink: '', clinicName: '', fabId: '', mrr: '',
    product: 'Reach', requestedTatHours: 72, ufrMonthBucket: '', isRenewalAccount: false,
  });

  const load = useCallback(async () => {
    try {
      const [r, b] = await Promise.all([api.bantuGetSlotRules(), api.bantuGetSlotBlocks()]);
      setRules(r.rules || []);
      setBlocks(b.items || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleEval() {
    setError('');
    setEvalRes(await api.bantuEvaluateSlotBlock({ ...form, mrr: Number(form.mrr) || 0 }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    try {
      await api.bantuCreateSlotBlock({ ...form, mrr: Number(form.mrr) || 0 });
      setForm({ ...form, clinicName: '', fabId: '', paymentLink: '' });
      setEvalRes(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAction(id, action) {
    await api.bantuSlotBlockAction(id, { action });
    load();
  }

  return (
    <div className="fade-in" data-testid="slot-blocking-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Slot Blocking &amp; Cooling Engine</h1>
          <p className="text-sm text-secondary mt-1">
            Enforces all 8 exact rules from <span className="mono-metric">Reach Slot Update_Blocking</span> + double-block prevention + 5-day cooling
          </p>
        </div>
        <button type="button" data-testid="slot-release-expired" className="btn btn-secondary" onClick={() => api.bantuReleaseExpiredBlocks().then(load)}>
          Auto-Release Expired
        </button>
      </div>

      {error && <div className="alert alert-error mb-4" data-testid="slot-block-error">{error}</div>}

      {/* Block Form */}
      <form onSubmit={handleCreate} className="card mb-4" style={{ padding: 18 }}>
        <div className="font-bold text-sm mb-3">Block / Hold Slot</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 8 }}>
          <input data-testid="block-city" className="input" placeholder="City *" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <input data-testid="block-zone" className="input" placeholder="Zone *" required value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} />
          <input data-testid="block-keyword" className="input" placeholder="Keyword *" required value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} />
          <input data-testid="block-position" className="input" placeholder="Position" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
          <input data-testid="block-clinic" className="input" placeholder="Clinic Name *" required value={form.clinicName} onChange={(e) => setForm({ ...form, clinicName: e.target.value })} />
          <input data-testid="block-fab" className="input" placeholder="Fab ID" value={form.fabId} onChange={(e) => setForm({ ...form, fabId: e.target.value })} />
          <select data-testid="block-case-type" className="input" value={form.caseType} onChange={(e) => setForm({ ...form, caseType: e.target.value })}>
            <option>Hunting</option><option>UFR</option><option>Special</option>
          </select>
          <select className="input" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })}>
            <option>Reach</option><option>Reach Spotlight</option><option>Prime</option>
          </select>
          <input className="input" type="number" placeholder="MRR (₹)" value={form.mrr} onChange={(e) => setForm({ ...form, mrr: e.target.value })} />
          <input className="input" placeholder="Payment Link (Razorpay)" value={form.paymentLink} onChange={(e) => setForm({ ...form, paymentLink: e.target.value })} />
          <label className="text-xs flex items-center gap-2">
            <input type="checkbox" checked={form.paymentReceived} onChange={(e) => setForm({ ...form, paymentReceived: e.target.checked })} /> Payment received
          </label>
          <label className="text-xs flex items-center gap-2">
            <input type="checkbox" checked={form.isRenewalAccount} onChange={(e) => setForm({ ...form, isRenewalAccount: e.target.checked })} /> Renewal account
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" data-testid="block-eval-btn" className="btn btn-secondary" onClick={handleEval}>Check Rules First</button>
          <button type="submit" data-testid="block-submit-btn" className="btn btn-primary">Block Slot</button>
        </div>
        {evalRes && (
          <div data-testid="block-eval-result" className="alert mt-3" style={{ background: 'var(--bg-card-hover)', fontSize: 12 }}>
            <strong>{evalRes.ruleApplied}</strong> · Status: <code>{evalRes.approvalStatus}</code> · Expires: {evalRes.expiresAt.slice(0, 16).replace('T', ' ')} UTC · Cooling ends: {evalRes.coolingEndsAt.slice(0, 10)}
            {evalRes.blockedReason && <div style={{ color: '#B45309', marginTop: 4 }}>{evalRes.blockedReason}</div>}
            {evalRes.warnings?.map((w, i) => <div key={i} style={{ color: '#B45309', marginTop: 2 }}>{w}</div>)}
          </div>
        )}
      </form>

      {/* Active & Recent Blocks Table */}
      <div className="card mb-6" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table>
            <thead><tr><th>Slot Key</th><th>Clinic</th><th>Case / Rule</th><th>Status / Approval</th><th>Expires</th><th>Cooling Ends</th><th>Actions</th></tr></thead>
            <tbody>
              {blocks.length === 0 && <tr><td colSpan={7} className="text-muted">No slot blocks recorded yet.</td></tr>}
              {blocks.map((b) => (
                <tr key={b.id}>
                  <td className="mono-metric text-xs">{b.slot_key}</td>
                  <td><strong>{b.clinic_name}</strong><div className="text-xs text-muted">{b.spoc}</div></td>
                  <td className="text-xs">{b.case_type} · {b.rule_applied}</td>
                  <td className="text-xs"><span className="badge badge-teal">{b.status}</span> <span className="mono-metric">{b.approval_status}</span></td>
                  <td className="mono-metric text-xs">{(b.expires_at || '').slice(0, 16).replace('T', ' ')}</td>
                  <td className="mono-metric text-xs">{(b.cooling_ends_at || '').slice(0, 10)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {b.approval_status === 'pending_madhusudan' && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAction(b.id, 'approve')}>Approve</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAction(b.id, 'reject')}>Reject</button>
                      </>
                    )}
                    {b.status === 'blocked' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleAction(b.id, 'release')}>Release</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exact 8 Rules Reference */}
      <div className="card" style={{ padding: 18 }}>
        <h2 className="section-title mb-3">Official Blocking Rules (Synced Schema from Rules Tab)</h2>
        <div className="table-container">
          <table>
            <thead><tr><th>#</th><th>Case Type</th><th>Condition</th><th>Policy</th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="mono-metric">{r.id}</td>
                  <td><strong>{r.caseType}</strong></td>
                  <td>{r.condition}</td>
                  <td className="text-sm">{r.policy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
