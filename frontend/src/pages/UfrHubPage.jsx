import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';

export default function UfrHubPage() {
  const [bucket, setBucket] = useState('UFR');
  const [city, setCity] = useState('');
  const [keyword, setKeyword] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (overrideBucket) => {
    setLoading(true);
    try {
      const res = await api.bantuGetUfr({
        bucket: overrideBucket !== undefined ? overrideBucket : bucket,
        city,
        keyword,
        limit: 150,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [bucket, city, keyword]);

  useEffect(() => { load(); }, []);

  const s = data?.summary || {};
  const items = data?.items || [];

  return (
    <div className="fade-in" data-testid="ufr-hub-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">UFR &amp; Renewal Hub</h1>
          <p className="text-sm text-secondary mt-1">
            M0 = UFR · M+1 = Upcoming UFR · Beyond M+1 = Non-UFR · Past end date = Expired / Churn Risk (Cooling: {data?.coolingDays ?? 5} days)
          </p>
        </div>
        <button type="button" data-testid="ufr-refresh-btn" className="btn btn-secondary" onClick={() => load()}>Refresh</button>
      </div>

      {data?.loadError && <div className="alert alert-warning mb-4" data-testid="ufr-load-error">{data.loadError}</div>}

      <div className="grid-4 mb-4">
        {[
          { key: 'UFR', label: 'UFR (Current Month)', count: s.ufr ?? 0, sub: `MRR at risk: ₹${(s.mrrAtRisk ?? 0).toLocaleString('en-IN')}`, color: '#EF4444' },
          { key: 'Upcoming UFR', label: 'Upcoming UFR (M+1)', count: s.upcomingUfr ?? 0, sub: `MRR: ₹${(s.upcomingMrr ?? 0).toLocaleString('en-IN')}`, color: '#F59E0B' },
          { key: 'Non-UFR', label: 'Non-UFR (Beyond M+1)', count: s.nonUfr ?? 0, sub: 'Protected active base', color: '#10B981' },
          { key: 'Expired', label: 'Expired / Churn Risk', count: s.expired ?? 0, sub: 'Win-back candidates', color: '#64748B' },
        ].map((k) => (
          <button
            key={k.key}
            type="button"
            data-testid={`ufr-bucket-${k.key.toLowerCase().replace(/\s+/g, '-')}`}
            className="card"
            onClick={() => { setBucket(k.key); load(k.key); }}
            style={{ padding: 16, textAlign: 'left', borderColor: bucket === k.key ? k.color : undefined, cursor: 'pointer' }}
          >
            <div className="text-xs font-bold text-muted">{k.label}</div>
            <div className="mono-metric" style={{ fontSize: 26, fontWeight: 800, color: k.color }}>{k.count}</div>
            <div className="text-xs text-secondary">{k.sub}</div>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input data-testid="ufr-filter-city" className="input" style={{ maxWidth: 180 }} placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
        <input data-testid="ufr-filter-keyword" className="input" style={{ maxWidth: 220 }} placeholder="Keyword / Speciality" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        <button type="button" data-testid="ufr-apply-filters" className="btn btn-primary" onClick={() => load()}>Apply</button>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table>
            <thead><tr><th>Fab ID</th><th>Clinic</th><th>City / Zone</th><th>Keyword / Pos</th><th>End Date</th><th>Days Left</th><th>Open After Cooling</th><th>MRR</th><th>Bucket</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={9}>Loading live UFR accounts...</td></tr>}
              {!loading && items.length === 0 && <tr><td colSpan={9} className="text-muted">No matching UFR records.</td></tr>}
              {!loading && items.map((r, i) => (
                <tr key={`${r.campaignId}-${i}`}>
                  <td className="mono-metric text-xs">{r.fabId}</td>
                  <td><strong>{r.clinicName}</strong></td>
                  <td className="text-xs">{r.city} · {r.zone}</td>
                  <td className="text-xs">{r.keyword} #{r.position}</td>
                  <td className="mono-metric text-xs">{r.endDate}</td>
                  <td className="mono-metric text-xs">{r.daysToExpiry ?? '—'} {r.alertTag && <span className="badge badge-teal">{r.alertTag}</span>}</td>
                  <td className="mono-metric text-xs">{r.openAfterCooling || '—'}</td>
                  <td className="mono-metric">₹{(r.mrr || 0).toLocaleString('en-IN')}</td>
                  <td><span className="badge badge-teal">{r.ufrBucket}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
