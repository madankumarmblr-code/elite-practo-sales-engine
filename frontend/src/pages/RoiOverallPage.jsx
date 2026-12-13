import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../api/client.js';
import { EnterpriseIcon } from '../components/EnterpriseIcon.jsx';
import AiPageBanner from '../components/AiPageBanner.jsx';

function formatInr(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
}

export default function RoiOverallPage({ onOpenAssistant }) {
  const [practiceId, setPracticeId] = useState('777457');
  const [searchQuery, setSearchQuery] = useState('');
  const [speciality, setSpeciality] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const loadRoi = useCallback(async (overrides = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.toolkitRoiOverall({
        practiceId: overrides.practiceId !== undefined ? overrides.practiceId : practiceId,
        query: overrides.query !== undefined ? overrides.query : '',
        speciality: overrides.speciality !== undefined ? overrides.speciality : speciality,
      });
      setData(res);
      if (res?.practice?.practiceId) {
        setPracticeId(res.practice.practiceId);
      }
    } catch (err) {
      setError(err.message || 'Failed to load Dashboard ROI Overall');
    } finally {
      setLoading(false);
    }
  }, [practiceId, speciality]);

  useEffect(() => {
    loadRoi();
    api.toolkitRoiPractices({ limit: 8 })
      .then((res) => setSuggestions(res?.practices || []))
      .catch(() => {});
  }, []);

  async function handlePracticeSearch(q) {
    setSearchQuery(q);
    try {
      const res = await api.toolkitRoiPractices({ query: q, limit: 10 });
      setSuggestions(res?.practices || []);
    } catch {}
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSpeciality('');
    await loadRoi({ practiceId: practiceId.trim(), query: searchQuery.trim(), speciality: '' });
  }

  async function handleSync() {
    setSyncing(true);
    setError('');
    try {
      await api.toolkitSync('roi');
      await loadRoi();
    } catch (err) {
      setError(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  const summary = data?.summary || {};
  const series = data?.monthlySeries || [];
  const matrix = data?.matrix || [];
  const months = data?.months || [];
  const specialities = data?.specialities || [];
  const maxListImpr = Math.max(...series.map((m) => m.listImpr), 1);
  const maxTxns = Math.max(...series.map((m) => m.txns), 1);

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard ROI Overall</h1>
          <p className="text-sm text-secondary mt-1">
            Practice-level Reach &amp; Spotlight ROI intelligence from <span className="mono-metric">raw_data</span> ({(data?.datasetTotalRows || 0).toLocaleString('en-IN')} rows)
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleSync} disabled={syncing}>
          <EnterpriseIcon name="refresh" size={15} />
          <span>{syncing ? 'Syncing raw_data...' : 'Sync Live Sheet'}</span>
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <AiPageBanner
        activePage="roi-overall"
        pageLabel="ROI Overall"
        contextData={{ practice: data?.practice, summary, selectedSpeciality: speciality }}
        onOpenAssistant={onOpenAssistant}
      />

      {/* Practice Selector & Search */}
      <form onSubmit={handleSubmit} className="card mb-6" style={{ padding: '18px 20px' }}>
        <div className="flex items-center gap-3 flex-wrap">
          <div style={{ width: 170 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Practice ID
            </label>
            <input
              className="input mono-metric"
              placeholder="e.g. 777457"
              value={practiceId}
              onChange={(e) => setPracticeId(e.target.value)}
            />
          </div>

          <div style={{ flex: 1, minWidth: 240 }}>
            <label className="text-xs font-bold text-muted" style={{ display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>
              Find Practice by Name or City
            </label>
            <input
              className="input"
              placeholder="Type clinic name or city (e.g. Sujivan, Skin Concepts, Bangalore)..."
              value={searchQuery}
              onChange={(e) => handlePracticeSearch(e.target.value)}
            />
          </div>

          <div style={{ alignSelf: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <EnterpriseIcon name="bar-chart" size={15} />
              <span>Load ROI</span>
            </button>
          </div>
        </div>

        {suggestions.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap mt-3" style={{ paddingTop: 12, borderTop: '1px solid #F1F5F9' }}>
            <span className="text-xs font-bold text-muted" style={{ textTransform: 'uppercase' }}>Practices:</span>
            {suggestions.slice(0, 7).map((p) => (
              <button
                key={p.practiceId}
                type="button"
                className={`btn btn-sm ${data?.practice?.practiceId === p.practiceId ? 'btn-primary' : 'btn-secondary'}`}
                style={{ borderRadius: 9999, padding: '4px 10px', fontSize: 11.5 }}
                onClick={() => {
                  setPracticeId(p.practiceId);
                  setSpeciality('');
                  loadRoi({ practiceId: p.practiceId, speciality: '' });
                }}
              >
                <span className="mono-metric">{p.practiceId}</span> · {p.practiceName?.slice(0, 22)} ({p.city})
              </button>
            ))}
          </div>
        )}
      </form>

      {/* Practice Hero Banner + Speciality Pills */}
      {data?.practice && (
        <div
          className="mb-6"
          style={{
            background: '#0B1020',
            color: '#FFFFFF',
            borderRadius: 16,
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div>
            <div className="text-xs" style={{ color: '#14B8A6', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Practice ID {data.practice.practiceId} · {data.practice.city}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{data.practice.practiceName}</div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              className={`btn btn-sm ${!speciality ? 'btn-primary' : 'btn-secondary'}`}
              style={{ borderRadius: 9999 }}
              onClick={() => {
                setSpeciality('');
                loadRoi({ speciality: '' });
              }}
            >
              All Specialities ({specialities.length})
            </button>
            {specialities.map((sp) => (
              <button
                key={sp}
                type="button"
                className={`btn btn-sm ${speciality === sp ? 'btn-primary' : 'btn-secondary'}`}
                style={{ borderRadius: 9999 }}
                onClick={() => {
                  setSpeciality(sp);
                  loadRoi({ speciality: sp });
                }}
              >
                {sp}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: 56, textAlign: 'center' }}>
          <div className="spinner" />
          <p className="text-muted text-sm mt-3">Aggregating monthly ROI metrics (first load downloads ~34MB raw_data once and caches it)...</p>
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid-4 mb-6">
            {[
              {
                label: 'Total Reach + Spotlight Spend',
                value: formatInr(summary.totalSpend),
                sub: `Reach ${formatInr(summary.totalReachSpend)} · Spot ${formatInr(summary.totalSpotlightSpend)}`,
                color: '#1456FD',
                soft: '#EEF4FF',
                icon: 'award',
              },
              {
                label: 'Reach Card Impressions',
                value: (summary.totalReachImpr || 0).toLocaleString('en-IN'),
                sub: `${(summary.totalReachClicks || 0).toLocaleString('en-IN')} clicks · ${summary.ctrPct || 0}% CTR`,
                color: '#7C3AED',
                soft: '#F5F3FF',
                icon: 'analytics',
              },
              {
                label: 'Total Transactions',
                value: (summary.totalTxns || 0).toLocaleString('en-IN'),
                sub: summary.costPerTxn ? `${formatInr(summary.costPerTxn)} cost / txn` : 'No spend recorded',
                color: '#10B981',
                soft: '#ECFDF5',
                icon: 'check-circle',
              },
              {
                label: 'Avg Weighted Rank',
                value: summary.avgRank != null ? `#${summary.avgRank}` : '—',
                sub: `${(summary.totalListImpr || 0).toLocaleString('en-IN')} listing · ${(summary.totalProfImpr || 0).toLocaleString('en-IN')} profile`,
                color: '#0D9488',
                soft: '#F0FDFA',
                icon: 'activity',
              },
            ].map((k) => (
              <div key={k.label} className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="flex items-center justify-between">
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: k.soft, color: k.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <EnterpriseIcon name={k.icon} size={17} />
                  </div>
                  <span className="text-xs text-muted" style={{ textAlign: 'right' }}>{k.sub}</span>
                </div>
                <div className="mono-metric" style={{ fontSize: 26, fontWeight: 800, color: k.color, lineHeight: 1.1 }}>{k.value}</div>
                <div className="text-sm font-bold" style={{ color: '#0F172A' }}>{k.label}</div>
              </div>
            ))}
          </div>

          {/* Pre vs Active Lift + Visual Monthly Trend Chart */}
          <div className="grid-2 mb-6" style={{ gap: 20 }}>
            <div className="card">
              <h2 className="section-title mb-4">Pre-Reach vs Active-Reach Lift</h2>
              <div className="grid-2" style={{ gap: 12 }}>
                <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div className="text-xs font-bold text-muted uppercase">Avg Monthly Txns</div>
                  <div className="flex items-center justify-between mt-2">
                    <div>
                      <div className="text-xs text-secondary">Pre ({summary.preMonthsCount || 0}m)</div>
                      <div className="mono-metric font-bold" style={{ fontSize: 18 }}>{summary.preAvgTxns ?? 0}</div>
                    </div>
                    <div>
                      <div className="text-xs text-secondary">Active ({summary.activeMonthsCount || 0}m)</div>
                      <div className="mono-metric font-bold" style={{ fontSize: 18, color: '#10B981' }}>{summary.postAvgTxns ?? 0}</div>
                    </div>
                    {summary.txnLiftPct != null && (
                      <span className={`badge ${summary.txnLiftPct >= 0 ? 'badge-green' : 'badge-red'}`}>
                        {summary.txnLiftPct >= 0 ? `+${summary.txnLiftPct}%` : `${summary.txnLiftPct}%`}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ padding: 14, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <div className="text-xs font-bold text-muted uppercase">Avg Listing Impressions</div>
                  <div className="flex items-center justify-between mt-2">
                    <div>
                      <div className="text-xs text-secondary">Pre</div>
                      <div className="mono-metric font-bold" style={{ fontSize: 18 }}>{(summary.preAvgListImpr || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-xs text-secondary">Active</div>
                      <div className="mono-metric font-bold" style={{ fontSize: 18, color: '#1456FD' }}>{(summary.postAvgListImpr || 0).toLocaleString('en-IN')}</div>
                    </div>
                    {summary.imprLiftPct != null && (
                      <span className={`badge ${summary.imprLiftPct >= 0 ? 'badge-blue' : 'badge-red'}`}>
                        {summary.imprLiftPct >= 0 ? `+${summary.imprLiftPct}%` : `${summary.imprLiftPct}%`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-title">Monthly Impressions &amp; Txn Trend</h2>
                <span className="text-xs text-muted">{series.length} months</span>
              </div>
              {series.length === 0 ? (
                <p className="text-muted text-sm">No monthly data for this practice.</p>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, paddingTop: 8 }}>
                  {series.slice(-16).map((m) => {
                    const hImpr = Math.max(Math.round((m.listImpr / maxListImpr) * 86), 4);
                    const hTxn = Math.max(Math.round((m.txns / maxTxns) * 86), 3);
                    return (
                      <div
                        key={m.month}
                        style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                        title={`${m.month}: ${m.listImpr} listing impr · ${m.txns} txns · Spend ${formatInr(m.totalSpend)}`}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 86 }}>
                          <div style={{ width: 6, height: hImpr, borderRadius: 3, background: '#1456FD' }} />
                          <div style={{ width: 6, height: hTxn, borderRadius: 3, background: '#10B981' }} />
                        </div>
                        <span className="mono-metric" style={{ fontSize: 9, color: '#94A3B8', writingMode: 'horizontal-tb' }}>
                          {m.month.slice(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Exact Speciality x Metric Matrix */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="flex items-center justify-between" style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0' }}>
              <h2 className="section-title">Monthly ROI Metrics Matrix</h2>
              <span className="text-xs text-muted">Zero-safe metrics (no #DIV/0!)</span>
            </div>
            {matrix.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }} className="text-muted text-sm">
                No metric rows found for this Practice ID.
              </div>
            ) : (
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th style={{ position: 'sticky', left: 0, background: '#F8FAFC', zIndex: 2 }}>Speciality</th>
                      <th>Metric</th>
                      {months.map((mo) => (
                        <th key={mo} className="mono-metric">{mo}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.map((row, idx) => (
                      <tr key={`${row.speciality}-${row.metric}-${idx}`}>
                        <td style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: '#FFFFFF' }}>
                          {row.speciality}
                        </td>
                        <td style={{ fontSize: 12.5, color: '#475569', whiteSpace: 'nowrap' }}>{row.metric}</td>
                        {months.map((mo) => {
                          const val = row.values[mo];
                          const isSpend = row.metric.includes('Spends');
                          return (
                            <td key={mo} className="mono-metric text-xs">
                              {val === '—' || val == null ? '—' : isSpend && val > 0 ? formatInr(val) : Number(val).toLocaleString('en-IN')}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
