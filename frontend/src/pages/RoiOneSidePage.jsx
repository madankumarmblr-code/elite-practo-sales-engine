import React, { useState, useEffect } from 'react';
import { api } from '../api/client.js';

export default function RoiOneSidePage() {
  const [city, setCity] = useState('');
  const [zone, setZone] = useState('');
  const [keyword, setKeyword] = useState('');
  const [position, setPosition] = useState('1');
  const [result, setResult] = useState(null);
  const [heatmap, setHeatmap] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.bantuGetHeatmap().then((r) => setHeatmap(r.items || [])).catch(() => {});
  }, []);

  async function handleCheck(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      setResult(await api.bantuGetRoiOneSide({ city, zone, keyword, position }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fade-in" data-testid="roi-one-side-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">ROI One Side &amp; Demand Heatmap</h1>
          <p className="text-sm text-secondary mt-1">
            Enter City + Zone + Keyword + Position for instant MRR, impressions, ROI, competitor &amp; tailored pitch
          </p>
        </div>
      </div>

      <form onSubmit={handleCheck} className="card mb-4" style={{ padding: 18, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <label className="text-xs font-bold text-muted">City *</label>
          <input data-testid="roi-city" className="input" required placeholder="e.g. Bangalore" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div style={{ flex: 1, minWidth: 150 }}>
          <label className="text-xs font-bold text-muted">Zone *</label>
          <input data-testid="roi-zone" className="input" required placeholder="e.g. Indiranagar" value={zone} onChange={(e) => setZone(e.target.value)} />
        </div>
        <div style={{ flex: 1, minWidth: 170 }}>
          <label className="text-xs font-bold text-muted">Keyword / Speciality *</label>
          <input data-testid="roi-keyword" className="input" required placeholder="e.g. General Dentistry" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        </div>
        <div style={{ width: 110 }}>
          <label className="text-xs font-bold text-muted">Position</label>
          <select data-testid="roi-position" className="input" value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="1">1st</option><option value="2">2nd</option><option value="3">3rd</option><option value="6">6th</option>
          </select>
        </div>
        <button type="submit" data-testid="roi-check-btn" className="btn btn-primary" disabled={loading}>
          {loading ? 'Checking...' : 'Calculate ROI'}
        </button>
      </form>

      {error && <div className="alert alert-error mb-4">{error}</div>}

      {result && (
        <div className="mb-6" data-testid="roi-result-panel">
          {result.errors?.length > 0 && (
            <div className="alert alert-warning mb-3">{result.errors.join(' | ')}</div>
          )}
          <div className="grid-4 mb-4">
            {[
              { label: 'Slot Status', val: result.slotStatus },
              { label: 'Est. Monthly MRR', val: `₹${(result.metrics?.monthlyMrr || 0).toLocaleString('en-IN')}` },
              { label: 'Avg Monthly Impressions', val: (result.metrics?.avgMonthlyImpressions || 0).toLocaleString('en-IN') },
              { label: 'Projected ROI / Payback', val: result.metrics?.roiMultiple ? `${result.metrics.roiMultiple}x · ${result.metrics.paybackDays}d` : 'N/A' },
            ].map((k) => (
              <div key={k.label} className="card" style={{ padding: 14 }}>
                <div className="text-xs text-muted font-bold">{k.label}</div>
                <div className="mono-metric" style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{k.val}</div>
              </div>
            ))}
          </div>
          <div className="card mb-4" style={{ padding: 18 }}>
            <h3 className="section-title mb-2">Recommended Pitch</h3>
            <p className="text-sm">{result.recommendationPitch}</p>
            <p className="text-xs text-muted mt-2">{result.assumptionsNote}</p>
          </div>
          {result.competitor && (
            <div className="card mb-4" style={{ padding: 16 }}>
              <div className="text-xs font-bold text-muted">CURRENT COMPETITOR</div>
              <div className="text-sm mt-1"><strong>{result.competitor.practiceName}</strong> (ID {result.competitor.practiceId}) · End: {result.competitor.endDate} · Status: {result.competitor.status}</div>
            </div>
          )}
        </div>
      )}

      {/* Demand vs Supply Heatmap */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <h2 className="section-title">City Slot Heatmap (Demand vs Supply)</h2>
        </div>
        <div className="table-container">
          <table>
            <thead><tr><th>City</th><th>Total Slots</th><th>Sold</th><th>Available</th><th>Utilization</th><th>Monthly Impressions</th><th>Demand/Slot</th></tr></thead>
            <tbody>
              {heatmap.length === 0 && <tr><td colSpan={7} className="text-muted">Sync Reach Toolkit or configure Redash keys to populate live heatmap.</td></tr>}
              {heatmap.map((h) => (
                <tr key={h.city}>
                  <td><strong>{h.city}</strong></td>
                  <td className="mono-metric">{h.totalSlots}</td>
                  <td className="mono-metric">{h.soldSlots}</td>
                  <td className="mono-metric">{h.availableSlots}</td>
                  <td className="mono-metric">{h.utilizationPct}%</td>
                  <td className="mono-metric">{h.totalImpressions.toLocaleString('en-IN')}</td>
                  <td className="mono-metric">{h.demandSupplyRatio.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
